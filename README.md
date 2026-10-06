# Orchestration Platform

An open-source process and decision orchestration platform in the spirit of Decisions.com, built on
Flowable 8, the bpmn.io editors and React MUI. Business analysts change workflows and rules tables in
the browser, test them against saved cases and deploy them; developers plug in systems and AI agents;
everything runs on standard BPMN and DMN with a full audit trail.

Four capital-markets use cases ship as demos, all with synthetic data:

| Use case | Shows |
|---|---|
| **Credit approval routing** | a rules table analysts own decides the approver; change it, test it, deploy it |
| **Client onboarding + KYC** | parallel screening connectors, an AI document review with human fallback, two rules tables, four-eyes approval, SLA escalation, CRM and limit set-up |
| **Trade settlement exceptions** | event-style intake, straight-through processing, rules-based break routing, automatic repair, AI repair suggestions, cutoff escalation |
| **Credit assessment generator** | documents uploaded, HTTP connectors defined without code, one AI draft per criterion in parallel, an analyst review workspace, band and routing rules, four-eyes approval, booking; also shown in the Credit desk end-user app |
| **Form gallery** | three forms that show every control and layout of the form designer: a trade ticket, a full onboarding intake, a credit memo |

## Run it

Needs Java 21, Node 22 and Python 3.10+. No database or Docker: the engine uses a local H2 file.

```powershell
.\scripts\start-dev.ps1        # Windows: engine, UI and both agents, each in a window
.\scripts\dev.ps1 start            # Windows: the same in the background, logs in .dev\logs
.\scripts\dev.ps1 restart engine    # after a Java change (also: stop, status, logs; targets engine | ui | agents | app | all)
.\scripts\dev.ps1 start app        # the example end-user application, http://localhost:5175
./scripts/start-dev.sh         # macOS / Linux
```

Then open http://localhost:5173, go to **Models**, open *Demo content* and press **Load the demo models into this project** (as Aisha, an administrator), and follow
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
| `engine-service` | Spring Boot 4 + Flowable 8 (BPMN, DMN, CMMN); projects as tenants (`/api/projects`), roles enforced on every write, dashboard settings (`/api/dashboards`); platform API `/api/models` with FEEL→JUEL translation, sandbox testing and a model registry; `/api/lookups` data sources for form controls (built-in lists, `application.yml`, and sources saved from the Data tab: REST APIs with parameters, headers and a try-it preview); `/api/processes/{key}/variables` observed case variables; REST connectors; mock external systems |
| [`packages/client`](packages/client/README.md) | `@orchestration/client`: the API client (engine and platform endpoints, user and project on every call) |
| [`packages/forms`](packages/forms/README.md) | `@orchestration/forms`: the form renderer and controls, `TaskForm` / `StartForm` / `FormView`, events, app components; controls behind `src/widgets/index.ts` |
| [`packages/dashboard`](packages/dashboard/README.md) | `@orchestration/dashboard`: case and task grids (AG Grid), case detail, statistics and charts, five dashboard templates, `WorkInbox` |
| [`packages/create-app`](packages/create-app/README.md) | `create-orchestration-app`: generates an end-user application configured in one file |
| `apps/example-app` | "Credit desk", an end-user application made with the generator (port 5175) |
| `platform-ui` | React + MUI, built on the packages: projects in the header and in every page's address, roles, inbox and dashboards with settings per process, start-a-case, process editor (bpmn-js) with a properties panel, platform palette and validation, rules editor (dmn-js) with test runner, form designer (drag-and-drop canvas, FEEL rules, variable catalogue, every MUI control plus AG Grid, mui-tiptap / CKEditor 5, MUI X pickers and tree view, app components), model registry; theme isolated in `src/theme/theme.ts` |
| `agents` | Python external workers: document review, settlement repair; pluggable LLM |
| `usecases/*` | per use case: `bpmn/`, `dmn/`, `forms/` (JSON Schema), `tests/` (rules test cases) |
| `docs` | [**playbook: credit assessment generator**](docs/playbooks/credit-assessment.md) (the AI-drafted, analyst-reviewed use case that shows nearly every capability; shipped ready to run), [**playbook: credit limit request**](docs/playbooks/credit-limit-request.md) (build a complete credit workflow in the browser, phase by phase; [template](docs/playbooks/use-case-template.md) for the next use case), [**complete guide**](docs/guide.md) (terminology, architecture, use cases, routing patterns), [architecture](docs/architecture.md), [demo walkthrough](docs/demo-script.md), [phase 0 findings](docs/phase-0-findings.md), [plan for case monitor, properties panel, new processes and forms from the UI](docs/plan-no-code-ui.md); presentable HTML versions in `docs/html/` (`npm run docs` in platform-ui), rendered diagrams in `docs/img/` (`npm run diagrams`), seven narrated **tutorial videos** regenerated from the running platform with `npm run tutorials` into `docs/videos/` (guide section 3.17) |
| `scripts` | start everything for a local demo |
| `.claude/skills` | `bpmn-authoring`: teaches an AI coding assistant the platform's conventions for creating and editing BPMN, DMN and forms, and the validate-test-deploy loop |

## Tests

```bash
cd engine-service && ./mvnw test      # 74 tests: translator, registry, lookups, connectors, files, cases, projects, roles, dashboards, CORS, use cases end to end
npm test                              # from the root: the packages (client, forms, dashboard, generator template) and platform-ui
cd agents && python -m unittest       # agent logic
cd platform-ui && npm run check:editor   # drives the process editor in a headless browser (engine + UI running)
cd platform-ui && npm run check:cases    # drives the case monitor: start, open, act on and complete a case
cd platform-ui && npm run check:authoring   # new process from a template, draft, reload, deploy, start; new table; import, export, upload
cd platform-ui && npm run check:forms       # drive the form designer: every control, rules, variables panel, drafts, publish, use it on a task
cd platform-ui && npm run check:projects     # projects kept apart, page addresses, grouped Models page
cd platform-ui && npm run check:roles        # viewer / rules editor / administrator, in the screens and in the engine
cd platform-ui && npm run check:dashboard    # dashboard settings, the five views, a task worked from the dashboard
cd platform-ui && npm run check:example-app  # the end-user application end to end (scripts\dev.ps1 start app)
cd platform-ui && npm run validate -- ../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml   # validate a BPMN file
```

## Status

Done: engine and platform API, translator, registry, editors with test runner, inbox and forms,
dashboard, four use cases end to end, three agents, headless-browser check of every screen; properties
panel, platform palette, badges and validation in the process editor (guide section 3.6); case monitor
on the dashboard with diagram progress, timeline, form, data and supervisor actions (guide section 3.7);
new processes and rules tables from templates, drafts in the registry, import/export of BPMN and DMN
files, uploads on the Models page, Start tab driven by the deployed processes (guide section 3.8);
form designer: the live form as a drag-and-drop canvas with 12-unit rows, sections and tabs, every MUI
control plus autocomplete with lookups, trees, amounts, date-times, rich text (mui-tiptap or CKEditor 5),
tables, an AG Grid data grid, repeating groups, calculated fields and decision buttons, FEEL rules for
visible / required / read-only / disabled, a variable catalogue derived from the process models (what
exists at the step that shows the form, what sets it, what real cases carried) with sample values, Test
mode, drafts and versioned publishing, three gallery forms (guide section 3.9); a Data tab where master
data sources for drop-downs are defined from any REST API or a static list and tried against the real
reply, with dependent drop-downs and whole-record storage (guide section 3.10); command-line validator;
connector and agent catalogue API; AI authoring skill. Projects (Flowable tenants) with a switcher, an
address for every page, roles enforced by the engine, a grouped Models page (guide sections 3.18–3.20);
dashboards in five views with settings per process (3.21); the forms and dashboards as libraries for any
React application, with events and app components (3.22); an end-user application generator and the
"Credit desk" example app (3.23).

Next: login (Keycloak/OIDC) replacing the personas (roles and queues then come from directory groups); publishing the packages to a registry; review/approve steps for drafts; Kafka intake for
the trade feed; PostgreSQL via Docker Compose; MCP server so assistants can operate the platform.

## Licences

Flowable, Keycloak, PostgreSQL: Apache 2.0. React, MUI, MUI X (pickers, tree view), RJSF, AG Grid
Community, mui-tiptap / Tiptap, feelin: MIT. bpmn.io toolkits: bpmn.io licence (free for commercial use;
the bpmn.io watermark must stay visible in the editors). CKEditor 5 is optional (`VITE_RICH_TEXT_EDITOR=ckeditor`)
and is GPL or commercial: set `VITE_CKEDITOR_LICENSE_KEY` to your key; the default `GPL` key is only
right for GPL-compatible deployments.
