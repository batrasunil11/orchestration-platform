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

Configuration: see flowable_worker.py (ENGINE_URL, WORKER_ID, POLL_SECONDS) and LLM_MODEL
(default claude-opus-5-5 for Anthropic, llama3.1 for Ollama).
"""

from __future__ import annotations

import logging
from typing import Any

from flowable_worker import FlowableWorker, ask_llm, llm_provider, parse_json

TOPIC = "ai-document-review"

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
    if llm_provider() == "none":
        return None
    try:
        return parse_json(ask_llm("You write concise, factual notes for bank compliance analysts. Never invent facts.", prompt) or "")
    except Exception as e:  # any provider failure falls back to the deterministic review
        log.warning("LLM review unavailable (%s); using deterministic review only", e)
        return None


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


if __name__ == "__main__":
    FlowableWorker(TOPIC, review, worker_id="doc-review-agent-1").run()
