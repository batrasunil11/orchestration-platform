# Agents

AI agents that take part in processes as **external workers**: the process reaches an agent step and
waits; an agent polls the engine, does its work, and returns variables. Rules tables decide what happens
next, and every step is audited by the engine like any other. Nothing here can approve anything on its
own; it can only inform a rule or a person.

| Agent | Topic | Used by |
|---|---|---|
| `document_review_agent.py` | `ai-document-review` | KYC review (client onboarding) |
| `settlement_repair_agent.py` | `ai-settlement-repair` | Trade settlement exceptions |
| `assessment_draft_agent.py` | `ai-draft-section` | Credit assessment generator (one copy per criteria section) |

All are built on `flowable_worker.py`, a 100-line external-worker client. A new agent is a function
from job variables to result variables plus one line to register its topic.

## Run

Python 3.10+, no dependencies for the deterministic mode.

```bash
cd agents
python document_review_agent.py            # polls http://localhost:8080 until stopped
python settlement_repair_agent.py          # second agent, same pattern
python assessment_draft_agent.py           # drafts assessment sections
python document_review_agent.py --once     # handle one waiting job and exit
python -m unittest                         # tests
```

## Plug in a model

| Provider | Set | Notes |
|---|---|---|
| Claude | `ANTHROPIC_API_KEY` (and `pip install anthropic`) | model from `LLM_MODEL`, default `claude-opus-5-5` |
| Local model | `OLLAMA_URL=http://localhost:11434` | model from `LLM_MODEL`, default `llama3.1`; no data leaves the machine |
| None | (nothing) | deterministic completeness check only |

The agent sends only the facts from the onboarding form. The model writes the review summary and can
lower the confidence score; it can never raise it above the deterministic completeness check.

If no agent is running, each process waits (90 s for KYC, 60 s for settlement) and then carries on without the AI step.
