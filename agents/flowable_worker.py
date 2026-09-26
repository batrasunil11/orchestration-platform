"""
Minimal Flowable external-worker client shared by the agents.

An agent registers a handler for a topic; the worker polls the engine, hands each job's
variables to the handler, and completes the job with the variables the handler returns.
Failures are reported back to the engine with retries so nothing is lost silently.

Configuration (environment):
    ENGINE_URL   default http://localhost:8080
    WORKER_ID    default <topic>-agent-1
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
from typing import Any, Callable

log = logging.getLogger("flowable-worker")

Handler = Callable[[dict[str, Any]], dict[str, Any]]


class FlowableWorker:
    def __init__(self, topic: str, handler: Handler, worker_id: str | None = None):
        self.topic = topic
        self.handler = handler
        self.engine_url = os.environ.get("ENGINE_URL", "http://localhost:8080").rstrip("/")
        self.worker_id = worker_id or os.environ.get("WORKER_ID", f"{topic}-agent-1")
        self.poll_seconds = float(os.environ.get("POLL_SECONDS", "3"))

    # ---- engine API -----------------------------------------------------------------------

    def _post(self, path: str, body: dict[str, Any]) -> Any:
        request = urllib.request.Request(
            self.engine_url + path,
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = response.read()
            return json.loads(payload) if payload else None

    def acquire(self) -> list[dict[str, Any]]:
        return self._post("/external-job-api/acquire/jobs", {
            "topic": self.topic,
            "lockDuration": "PT2M",
            "numberOfTasks": 1,
            "workerId": self.worker_id,
            "scopeType": "bpmn",
        }) or []

    def complete(self, job_id: str, variables: dict[str, Any]) -> None:
        self._post(f"/external-job-api/acquire/jobs/{job_id}/complete", {
            "workerId": self.worker_id,
            "variables": [
                {"name": name, "type": variable_type(value), "value": value}
                for name, value in variables.items()
            ],
        })

    def fail(self, job_id: str, message: str) -> None:
        self._post(f"/external-job-api/acquire/jobs/{job_id}/fail", {
            "workerId": self.worker_id,
            "errorMessage": message[:2000],
            "retries": 3,
            "retryTimeout": "PT30S",
        })

    # ---- loop -----------------------------------------------------------------------------

    def run_once(self) -> int:
        """Acquire and process up to one job. Returns the number of jobs handled."""
        jobs = self.acquire()
        for job in jobs:
            facts = {v["name"]: v.get("value") for v in job.get("variables", [])}
            log.info("[%s] job %s", self.topic, job["id"])
            try:
                result = self.handler(facts)
                self.complete(job["id"], result)
                log.info("[%s] completed: %s", self.topic, result)
            except Exception as e:  # report to the engine rather than dropping the job
                log.exception("[%s] handler failed", self.topic)
                self.fail(job["id"], str(e))
        return len(jobs)

    def run(self, argv: list[str] | None = None) -> None:
        argv = sys.argv[1:] if argv is None else argv
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
        log.info("worker %s polling %s for topic %s", self.worker_id, self.engine_url, self.topic)
        if "--once" in argv:
            log.info("handled %d job(s)", self.run_once())
            return
        while True:
            try:
                if self.run_once() == 0:
                    time.sleep(self.poll_seconds)
            except urllib.error.URLError as e:
                log.warning("engine unreachable (%s); retrying in %ss", e.reason, self.poll_seconds * 3)
                time.sleep(self.poll_seconds * 3)
            except KeyboardInterrupt:
                log.info("stopping")
                return


def variable_type(value: Any) -> str:
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "double"
    if isinstance(value, (list, dict)):
        return "json"
    return "string"


def llm_provider() -> str:
    if os.environ.get("ANTHROPIC_API_KEY"):
        return "anthropic"
    if os.environ.get("OLLAMA_URL"):
        return "ollama"
    return "none"


def ask_llm(system: str, prompt: str) -> str | None:
    """Ask the configured model for a text answer; None when no provider is configured."""
    provider = llm_provider()
    if provider == "anthropic":
        import anthropic  # optional dependency

        client = anthropic.Anthropic()
        response = client.messages.create(
            model=os.environ.get("LLM_MODEL", "claude-opus-5-5"),
            max_tokens=2000,
            output_config={"effort": "low"},
            system=system,
            messages=[{"role": "user", "content": prompt}],
        )
        if response.stop_reason == "refusal":
            raise RuntimeError("model declined the request")
        return "".join(block.text for block in response.content if block.type == "text")
    if provider == "ollama":
        request = urllib.request.Request(
            os.environ["OLLAMA_URL"].rstrip("/") + "/api/generate",
            data=json.dumps({"model": os.environ.get("LLM_MODEL", "llama3.1"), "system": system,
                             "prompt": prompt, "stream": False, "format": "json"}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            return json.loads(response.read())["response"]
    return None


def parse_json(text: str) -> dict[str, Any]:
    """Tolerates code fences and prose around a JSON object."""
    cleaned = text.strip()
    return json.loads(cleaned[cleaned.find("{"): cleaned.rfind("}") + 1])
