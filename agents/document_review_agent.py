"""
AI document review agent.

Runs as a Flowable *external worker*: it polls the engine for jobs on the topic
``ai-document-review``, reviews the KYC document set for a new client, and completes
the job with three variables the rules table then uses:

    docConfidence      0..1   how complete and consistent the document set is
    docReviewSummary   text   a short, human-readable review
    missingDocuments   text   comma-separated list of required documents not supplied

The review has two layers:

1. A deterministic completeness check (required documents per entity type). This
   sets the *ceiling* for confidence and always runs, so the outcome is explainable.
2. Optionally, an LLM writes the summary and can flag concerns that *lower* the
   confidence. It can never raise it above the deterministic ceiling: AI can
   escalate a case to a human, it cannot wave one through.

Providers (picked from the environment, first match wins):
    ANTHROPIC_API_KEY set   -> Claude via the official SDK (pip install anthropic)
    OLLAMA_URL set          -> a local model through Ollama, e.g. http://localhost:11434
    neither                 -> deterministic review only

Configuration:
    ENGINE_URL   default http://localhost:8080
    WORKER_ID    default doc-review-agent-1
    LLM_MODEL    default claude-opus-5 (Anthropic) or llama3.1 (Ollama)
    POLL_SECONDS default 3
"""

from __future__ import annotations

import json
import logging
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any

ENGINE_URL = os.environ.get("ENGINE_URL", "http://localhost:8080").rstrip("/")
WORKER_ID = os.environ.get("WORKER_ID", "doc-review-agent-1")
TOPIC = "ai-document-review"
POLL_SECONDS = float(os.environ.get("POLL_SECONDS", "3"))
LOCK_DURATION = "PT2M"

log = logging.getLogger("document-review-agent")

# Which documents a complete file contains, by entity type (illustrative, not policy)
REQUIRED_DOCUMENTS: dict[str, list[str]] = {
    "CORPORATE": ["CERTIFICATE_OF_INCORPORATION", "REGISTER_OF_DIRECTORS", "OWNERSHIP_CHART", "FINANCIAL_STATEMENTS", "TAX_FORM"],
    "FINANCIAL_INSTITUTION": ["CERTIFICATE_OF_INCORPORATION", "REGISTER_OF_DIRECTORS", "FINANCIAL_STATEMENTS", "TAX_FORM"],
    "FUND": ["CERTIFICATE_OF_INCORPORATION", "OWNERSHIP_CHART", "FINANCIAL_STATEMENTS", "TAX_FORM", "BOARD_RESOLUTION"],
    "SPV": ["CERTIFICATE_OF_INCORPORATION", "REGISTER_OF_DIRECTORS", "OWNERSHIP_CHART", "FINANCIAL_STATEMENTS", "TAX_FORM", "BOARD_RESOLUTION"],
    "TRUST": ["CERTIFICATE_OF_INCORPORATION", "REGISTER_OF_DIRECTORS", "OWNERSHIP_CHART", "FINANCIAL_STATEMENTS", "TAX_FORM", "BOARD_RESOLUTION"],
    "SOVEREIGN": ["BOARD_RESOLUTION", "TAX_FORM"],
}
DOCUMENT_LABELS = {
    "CERTIFICATE_OF_INCORPORATION": "certificate of incorporation",
    "REGISTER_OF_DIRECTORS": "register of directors",
    "OWNERSHIP_CHART": "ownership chart",
    "FINANCIAL_STATEMENTS": "audited financial statements",
    "TAX_FORM": "tax form",
    "BOARD_RESOLUTION": "board resolution",
}


# ---- engine API -------------------------------------------------------------------------------

def _post(path: str, body: dict[str, Any]) -> Any:
    request = urllib.request.Request(
        ENGINE_URL + path,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def acquire_jobs() -> list[dict[str, Any]]:
    return _post("/external-job-api/acquire/jobs", {
        "topic": TOPIC,
        "lockDuration": LOCK_DURATION,
        "numberOfTasks": 1,
        "workerId": WORKER_ID,
        "scopeType": "bpmn",
    }) or []


def complete_job(job_id: str, variables: dict[str, Any]) -> None:
    _post(f"/external-job-api/acquire/jobs/{job_id}/complete", {
        "workerId": WORKER_ID,
        "variables": [
            {"name": name, "type": "double" if isinstance(value, float) else "string", "value": value}
            for name, value in variables.items()
        ],
    })


def fail_job(job_id: str, message: str) -> None:
    _post(f"/external-job-api/acquire/jobs/{job_id}/fail", {
        "workerId": WORKER_ID,
        "errorMessage": message[:2000],
        "retries": 3,
        "retryTimeout": "PT30S",
    })


def job_variables(job: dict[str, Any]) -> dict[str, Any]:
    return {v["name"]: v.get("value") for v in job.get("variables", [])}


# ---- review -----------------------------------------------------------------------------------

def documents_provided(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(v) for v in value]
    return [part.strip() for part in str(value).split(",") if part.strip()]


def deterministic_review(facts: dict[str, Any]) -> dict[str, Any]:
    entity_type = str(facts.get("entityType") or "CORPORATE")
    required = REQUIRED_DOCUMENTS.get(entity_type, REQUIRED_DOCUMENTS["CORPORATE"])
    provided = documents_provided(facts.get("documentsProvided"))
    missing = [doc for doc in required if doc not in provided]
    coverage = (len(required) - len(missing)) / len(required)
    confidence = round(min(0.95, 0.95 * coverage), 2)
    if missing:
        summary = (f"{len(required) - len(missing)} of {len(required)} required documents supplied for a "
                   f"{entity_type.lower().replace('_', ' ')}; missing: "
                   + ", ".join(DOCUMENT_LABELS.get(m, m) for m in missing) + ".")
    else:
        summary = f"All {len(required)} required documents for a {entity_type.lower().replace('_', ' ')} are present."
    return {"confidence": confidence, "summary": summary, "missing": missing}


def llm_review(facts: dict[str, Any], baseline: dict[str, Any]) -> dict[str, Any] | None:
    """Ask a model for a summary and concerns. Returns None when no provider is configured or the call fails."""
    prompt = (
        "You are assisting a KYC analyst at a bank with a corporate client onboarding. "
        "Using only the facts below, write a 2-3 sentence document review for the analyst and list any concerns "
        "an experienced analyst would raise about the document set or the client profile. "
        "Reply with JSON only, in the form "
        '{"summary": "...", "concerns": ["..."], "confidence_adjustment": -0.0}. '
        "confidence_adjustment is 0 or a negative number down to -0.5 reflecting how much your concerns "
        "should lower confidence that the file is ready.\n\n"
        f"Legal name: {facts.get('legalName')}\n"
        f"Entity type: {facts.get('entityType')}\n"
        f"Country of incorporation: {facts.get('countryOfIncorporation')}\n"
        f"Principal owner: {facts.get('principalOwner')}\n"
        f"Expected annual volume (USD): {facts.get('expectedAnnualVolume')}\n"
        f"Documents provided: {', '.join(documents_provided(facts.get('documentsProvided'))) or 'none'}\n"
        f"Completeness check: {baseline['summary']}\n"
    )
    try:
        if os.environ.get("ANTHROPIC_API_KEY"):
            text = _ask_claude(prompt)
        elif os.environ.get("OLLAMA_URL"):
            text = _ask_ollama(prompt)
        else:
            return None
        return _parse_json(text)
    except Exception as e:  # any provider failure falls back to the deterministic review
        log.warning("LLM review unavailable (%s); using deterministic review only", e)
        return None


def _ask_claude(prompt: str) -> str:
    import anthropic  # optional dependency

    client = anthropic.Anthropic()
    response = client.messages.create(
        model=os.environ.get("LLM_MODEL", "claude-opus-5"),
        max_tokens=2000,
        output_config={"effort": "low"},
        system="You write concise, factual notes for bank compliance analysts. Never invent facts.",
        messages=[{"role": "user", "content": prompt}],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError("model declined the request")
    return "".join(block.text for block in response.content if block.type == "text")


def _ask_ollama(prompt: str) -> str:
    request = urllib.request.Request(
        os.environ["OLLAMA_URL"].rstrip("/") + "/api/generate",
        data=json.dumps({"model": os.environ.get("LLM_MODEL", "llama3.1"), "prompt": prompt,
                         "stream": False, "format": "json"}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read())["response"]


def _parse_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        cleaned = cleaned[cleaned.find("{"):]
    return json.loads(cleaned[cleaned.find("{"): cleaned.rfind("}") + 1])


def review(facts: dict[str, Any]) -> dict[str, Any]:
    baseline = deterministic_review(facts)
    confidence = baseline["confidence"]
    summary = baseline["summary"]

    llm = llm_review(facts, baseline)
    if llm:
        adjustment = float(llm.get("confidence_adjustment") or 0)
        confidence = round(max(0.0, min(confidence, confidence + min(0.0, adjustment))), 2)
        concerns = [str(c) for c in llm.get("concerns") or []]
        summary = str(llm.get("summary") or summary)
        if concerns:
            summary += " Concerns: " + "; ".join(concerns)
        summary = "[AI-assisted] " + summary

    return {
        "docConfidence": float(confidence),
        "docReviewSummary": summary,
        "missingDocuments": ",".join(baseline["missing"]),
    }


# ---- main loop ----------------------------------------------------------------------------------

def run_once() -> int:
    """Acquire and process up to one job. Returns the number of jobs handled."""
    jobs = acquire_jobs()
    for job in jobs:
        facts = job_variables(job)
        log.info("reviewing %s (%s)", facts.get("legalName"), job["id"])
        try:
            result = review(facts)
            complete_job(job["id"], result)
            log.info("completed: confidence=%.2f %s", result["docConfidence"], result["docReviewSummary"])
        except Exception as e:
            log.exception("review failed")
            fail_job(job["id"], str(e))
    return len(jobs)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    provider = "Claude" if os.environ.get("ANTHROPIC_API_KEY") else "Ollama" if os.environ.get("OLLAMA_URL") else "deterministic only"
    log.info("document review agent %s polling %s for topic %s (LLM: %s)", WORKER_ID, ENGINE_URL, TOPIC, provider)
    if "--once" in sys.argv:
        handled = run_once()
        log.info("handled %d job(s)", handled)
        return
    while True:
        try:
            if run_once() == 0:
                time.sleep(POLL_SECONDS)
        except urllib.error.URLError as e:
            log.warning("engine unreachable (%s); retrying in %ss", e.reason, POLL_SECONDS * 3)
            time.sleep(POLL_SECONDS * 3)
        except KeyboardInterrupt:
            log.info("stopping")
            return


if __name__ == "__main__":
    main()
