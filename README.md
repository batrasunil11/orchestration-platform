# Orchestration Platform

An open-source process and decision orchestration platform in the spirit of Decisions.com, built on
Flowable 8, the bpmn.io editors and React MUI. Business analysts change workflows and rules tables in
the browser, test them against saved cases and deploy them; developers plug in systems and AI agents;
everything runs on standard BPMN and DMN with a full audit trail.

Three capital-markets use cases ship as demos, all with synthetic data:

| Use case | Shows |
|---|---|
| **Credit approval routing** | a rules table analysts own decides the approver; change it, test it, deploy it |
| **Client onboarding + KYC** | parallel screening connectors, an AI document review with human fallback, two rules tables, four-eyes approval, SLA escalation, CRM and limit set-up |
| **Trade settlement exceptions** | event-style intake, straight-through processing, rules-based break routing, automatic repair, AI repair suggestions, cutoff escalation |

## Run it

Needs Java 21, Node 22 and Python 3.10+. No database or Docker: the engine uses a local H2 file.

```powershell
.\scripts\start-dev.ps1        # Windows: engine, UI and both agents, each in a window
./scripts/start-dev.sh         # macOS / Linux
```

Then open http://localhost:5173, go to **Models**, press **Deploy all demo models**, and follow
[docs/demo-script.md](docs/demo-script.md). Or start the parts by hand:

```bash
cd engine-service && ./mvnw spring-boot:run          # http://localhost:8080
cd platform-ui && npm install && npm run dev         # http://localhost:5173
cd agents && python document_review_agent.py         # optional; processes fall back to humans without it
cd agents && python settlement_repair_agent.py
```

To have an LLM write the agents' summaries, set `ANTHROPIC_API_KEY` (and `pip install anthropic`) or
`OLLAMA_URL` before starting the agents. Without either they run deterministic checks only.

## Repository

| Folder | Contents |
|---|---|
| `engine-service` | Spring Boot 4 + Flowable 8 (BPMN, DMN, CMMN); platform API `/api/models` with FEEL→JUEL translation, sandbox testing and a model registry; REST connectors; mock external systems |
| `platform-ui` | React + MUI: inbox with JSON Schema forms, start-a-case, process editor (bpmn-js) with a properties panel, platform palette and validation, rules editor (dmn-js) with test runner, form builder with live preview, dashboard with case monitor, model registry; theme isolated in `src/theme/theme.ts`, form renderer behind `src/forms/index.ts` |
| `agents` | Python external workers: document review, settlement repair; pluggable LLM |
| `usecases/*` | per use case: `bpmn/`, `dmn/`, `forms/` (JSON Schema), `tests/` (rules test cases) |
| `docs` | [**complete guide**](docs/guide.md) (terminology, architecture, use cases, routing patterns), [architecture](docs/architecture.md), [demo walkthrough](docs/demo-script.md), [phase 0 findings](docs/phase-0-findings.md), [plan for case monitor, properties panel, new processes and forms from the UI](docs/plan-no-code-ui.md); presentable HTML versions in `docs/html/` (`npm run docs` in platform-ui), rendered diagrams in `docs/img/` (`npm run diagrams`) |
| `scripts` | start everything for a local demo |
| `.claude/skills` | `bpmn-authoring`: teaches an AI coding assistant the platform's conventions for creating and editing BPMN, DMN and forms, and the validate-test-deploy loop |

## Tests

```bash
cd engine-service && ./mvnw test      # 42 tests: translator, registry, three end-to-end use case runs
cd platform-ui && npm test            # editor extension, conditions, durations, element model, validation
cd agents && python -m unittest       # agent logic
cd platform-ui && npm run check:editor   # drives the process editor in a headless browser (engine + UI running)
cd platform-ui && npm run check:cases    # drives the case monitor: start, open, act on and complete a case
cd platform-ui && npm run check:authoring   # new process from a template, draft, reload, deploy, start; new table; import, export, upload
cd platform-ui && npm run check:forms       # build a form with a conditional field, preview, draft, publish, use it on a task
cd platform-ui && npm run validate -- ../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml   # validate a BPMN file
```

## Status

Done: engine and platform API, translator, registry, editors with test runner, inbox and forms,
dashboard, three use cases end to end, two agents, headless-browser check of every screen; properties
panel, platform palette, badges and validation in the process editor (guide section 3.6); case monitor
on the dashboard with diagram progress, timeline, form, data and supervisor actions (guide section 3.7);
new processes and rules tables from templates, drafts in the registry, import/export of BPMN and DMN
files, uploads on the Models page, Start tab driven by the deployed processes (guide section 3.8);
form builder with click-or-drag controls, responsive multi-column layout with section headings,
live preview at desktop/tablet/phone widths, conditional fields, rich text and table controls
behind a component registry, pre-fill from case data, drafts and versioned publishing,
forms picked from a drop-down on any step with "Open form" (guide section 3.9); command-line
validator; connector and agent catalogue API; AI authoring skill.

Next: login (Keycloak/OIDC) replacing the personas; review/approve steps for drafts; Kafka intake for
the trade feed; PostgreSQL via Docker Compose; MCP server so assistants can operate the platform.

## Licences

Flowable, Keycloak, PostgreSQL: Apache 2.0. React, MUI, RJSF: MIT. bpmn.io toolkits: bpmn.io licence
(free for commercial use; the bpmn.io watermark must stay visible in the editors).
