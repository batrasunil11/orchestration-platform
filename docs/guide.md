---
title: Orchestration Platform - Complete Guide
subtitle: Terminology, architecture, how to run it, and the use cases it covers
---

# Orchestration Platform - Complete Guide

This guide explains the platform from the ground up: the words you will hear (BPMN, DMN, engine,
connector, agent), the engine we build on (Flowable) and why, how the user interface is made, how the
code is organised, how to run it, and each of the three capital-markets use cases it ships with,
including the routing logic behind them.

It is written for someone who has not worked with workflow tools before; readers who know BPMN and
DMN can go straight to section 3.

---

## 1. What the platform is, in one page

Banks run on **processes**: a client is onboarded, a credit request is approved, a trade is settled,
a break is investigated. Each process is a sequence of steps done by people, systems and, increasingly,
AI. Today those steps are usually stitched together by e-mail, spreadsheets and hard-coded logic inside
applications. Changing "who approves a loan above 50 million" means a change request, a developer, a
test cycle and a release.

An **orchestration platform** takes the process out of the code and makes it a *model*:

- the **flow** (which step comes after which, who does it, what happens on a timeout) is a diagram;
- the **decisions** (who approves, which desk works the case, how risky is this client) are tables;
- the **screens** people fill in are forms described in a schema, not hand-written pages;
- systems and AI agents are plugged in as steps in the flow.

The **engine** reads those models and runs them: it creates the tasks, calls the systems, waits for
people, starts timers, escalates, and records every step for audit. When a business analyst changes a
decision table, the next case follows the new rule. Nothing is recompiled or redeployed.

Commercial products in this space include Decisions.com, Pega, Appian, Camunda and Flowable Enterprise.
This platform assembles the same capabilities from open-source parts, in a way that can be rebuilt inside
a bank without buying a licence, and is designed so that a licensed product could replace the core later
with the models carried over.

### What it does today

| Capability | How it is delivered |
|---|---|
| Design a process | BPMN editor in the browser (bpmn.io) with a **properties panel** in business language: click any step to see and change its form, queue, due date, rules table, connector or AI agent; palette entries for *Human task*, *Rules task*, *Connector*, *AI agent*, *Call process*; a **Check** that lists problems before deploy (section 3.6). **New** processes and rules tables from templates, **drafts** saved in the registry, **import and export** of BPMN and DMN files made in any tool (section 3.8) |
| Design decision logic | DMN decision-table editor in the browser, with **saved test cases** you run before deploying |
| Work tasks | Inbox per role in a grid (my tasks / my queues / everyone), each task with its form, Pick up and Put back; wide forms open as a full page; every task has its own address |
| Design forms | **Form designer** in the browser: the live form is the canvas; drag controls onto it, rows on a 12-unit grid, sections and tabs; every MUI control plus autocomplete with lookups, trees, amounts, date-times, rich text, tables, an AG Grid data grid, repeating groups, calculated fields and decision buttons; visible / required / read-only / disabled **rules** in FEEL; a **variable catalogue** derived from the process models says which case variables exist at the step that shows the form; Test mode, drafts, versioned publishing (section 3.9). **Data sources** for drop-downs: master data from any REST API or a static list, defined and tried in the browser, with dependent drop-downs (section 3.10) |
| Start work | Start forms for each process; a trade-feed replay for the settlement case |
| Integrate systems | Connectors: small Java classes that call a REST API and copy the reply into the case |
| Use AI | Agents in Python that pick up work from the engine and return an opinion the rules or a person act on |
| Enforce SLAs | Due dates, priorities, timers and escalation tasks in the models |
| Govern | Every deployed version is kept with the author's original file; the engine audits every step |
| Monitor | **Dashboards** in five views (my work, cases, operations, team, analytics) for every process or one: cases and tasks in grids filtered by status and by case data, statistics, charts; open a case to see its progress on the diagram, the timeline, the waiting form (complete it there), all its data, and supervisor actions. **Dashboard settings** per process give statuses in business words, columns and filters (sections 3.7, 3.21) |
| Organise | **Projects**: each team's processes, rules, forms and cases apart, switched in the header; every page has an address; **roles** (viewer, rules editor, author, administrator) decide who may change what, in the screens and in the engine (sections 3.18–3.20) |
| Build applications | The platform's forms and dashboards as **libraries** for any React application, with events and app components; a **generator** for end-user applications configured in one file (sections 3.22, 3.23) |

### What is deliberately left for the next phase

Login (users, their groups and their roles come from a persona menu today), the review and approve steps of the model
lifecycle (drafts exist; review and approval do not yet), Kafka intake for the trade feed, and
PostgreSQL via Docker. All are listed in the roadmap in section 12. Everything in
`docs/plan-no-code-ui.md` (case monitor, properties panel, authoring, forms) is delivered.

---

## 2. Key terminology

### 2.1 BPMN - Business Process Model and Notation

BPMN is the international standard (ISO 19510) for drawing business processes so that both people and
software understand them. A BPMN diagram is not just a picture: the engine executes it. The file behind
the picture is XML; you never need to read it.

The symbols used in this platform:

| Symbol | Name | Meaning | Example here |
|---|---|---|---|
| ○ thin circle | **Start event** | where a case begins | *Trade received*, *Onboarding requested* |
| ◎ thick circle | **End event** | where a case ends; a process can have several ends | *Settled straight through*, *Onboarding declined* |
| ▭ with a person icon | **User task** | a human does something, usually through a form | *KYC analyst review* |
| ▭ with a cog icon | **Service task** | the engine does something itself or through a connector | *Sanctions screening*, *Create client in CRM* |
| ▭ with a table icon (here also a cog) | **Business rule task** | the engine evaluates a DMN decision table and stores the result | *Determine approval authority* |
| ▭ with a **+** | **Call activity** | run another process as a sub-process | *KYC review* inside *Client onboarding* |
| ◇ with **X** | **Exclusive gateway** | a decision point: exactly one outgoing path is taken, based on a condition | *Matched?*, *Review level?* |
| ◇ with **+** | **Parallel gateway** | split into several paths that run at the same time, then wait for all of them | the four KYC checks run in parallel |
| ◷ clock on a task border | **Timer boundary event** | if the task is still running after a duration, do something: escalate (non-interrupting, dashed) or abandon the task (interrupting, solid) | *Overdue*, *No answer in time* |
| → arrow | **Sequence flow** | the order of steps; can carry a condition | `${matchStatus == 'MATCHED'}` |

Some vocabulary that goes with it:

- **Process definition**: the model. **Process instance** (or *case*): one running execution of it,
  e.g. the onboarding of one client. Thousands of instances can run from one definition.
- **Version**: every deployment of a changed model creates a new version. Instances already running
  finish on the version they started with; new instances use the latest. This is how a rule can change
  at 11:00 without disturbing cases started at 10:59.
- **Variable**: a named value attached to a case (`exposureAmount`, `riskRating`, `kycDecision`).
  Forms write variables, connectors write variables, rules read and write variables, gateways test them.
- **Candidate group**: the team a task is offered to (`KYC_ANALYST`). Anyone in the group can claim
  and complete it. An **assignee** is one named person.
- **Due date** and **priority**: set on a task by the model, shown in the inbox, used for SLA reporting.

### 2.2 DMN - Decision Model and Notation

DMN is the companion standard for **decisions**. Its main artefact is the **decision table**: rows are
rules, columns are the inputs the rule looks at and the outputs it produces. Analysts read and edit it
like a spreadsheet. The engine evaluates it in a millisecond.

The *Approval Authority* table from the credit use case:

| # | Exposure amount | Internal rating | → Approver level | → Committee required |
|---|---|---|---|---|
| 1 | `>= 50000000` | `-` | `"CREDIT_COMMITTEE"` | `true` |
| 2 | `-` | `"BB","B","CCC"` | `"CREDIT_COMMITTEE"` | `true` |
| 3 | `[10000000..50000000)` | `"AAA","AA","A","BBB"` | `"MANAGING_DIRECTOR"` | `false` |
| 4 | `< 10000000` | `"AAA","AA","A","BBB"` | `"DIRECTOR"` | `false` |

How to read it:

- `-` means "any value".
- `"BB","B","CCC"` means "one of these".
- `[10000000..50000000)` is a range: `[` includes the bound, `)` excludes it, so 10 million to
  49,999,999.
- **Hit policy** says what happens when several rows match. All tables here use **First**: rows are
  checked top to bottom and the first match wins, so order matters and the last row is usually a
  catch-all. Other policies exist (*Unique*: exactly one row may match; *Collect*: gather all matches).
- The condition language is **FEEL** (Friendly Enough Expression Language), part of the DMN standard.

Why decisions live in tables rather than in the diagram: a diagram with a gateway per threshold becomes
unreadable and every change is a diagram change. A table with the same logic is one screen, can be
tested row by row, and the diagram stays stable ("route the break") while the table changes often.

### 2.3 CMMN - Case Management Model and Notation

The third standard of the family, for **unstructured work**: a case where the order of activities is
not fixed and a case worker decides what to do next, with rules about what is allowed when. Flowable
includes a CMMN engine. This platform does not use CMMN yet: onboarding and settlement are modelled as
BPMN plus a case record, which is what most commercial products do too. CMMN is available if a use case
needs it (for example a long-running client review with optional, repeatable activities).

### 2.4 Process engine

The **engine** is the software that executes models. Given a deployed BPMN file it knows how to:
create an instance, evaluate gateways, create user tasks and offer them to groups, call service tasks,
wait for external systems, run timers in the background, keep every variable, and write a **history**
of every step (who did what, when, how long it waited). It exposes all of this through a **REST API**,
which is how the user interface and the agents talk to it.

### 2.5 Flowable

**Flowable** is the engine this platform uses. It is:

- open source under the **Apache 2.0** licence (free, including for commercial use);
- a Java library that we embed in our own Spring Boot service, so it runs wherever Java runs;
- three engines in one: **BPMN, CMMN and DMN**, sharing one database and one API;
- the direct descendant of **Activiti**: the original Activiti authors created Flowable in 2016 and have
  developed it since. Alfresco's paid product (Alfresco Process Services) is built on Activiti, so
  Flowable and Alfresco are close relatives: same concepts, same model files with a different namespace.

Flowable comes in two editions. **Flowable Open Source** is the engine and REST API with no user
interface: that is exactly what this platform builds on and adds a UI to. **Flowable Enterprise** adds
a modelling tool, a work application, monitoring, and vendor support, on the *same* engine; models made
here run on it unchanged.

Why Flowable rather than the alternatives:

| Option | Position |
|---|---|
| **Activiti (open source)** | maintained by Hyland mainly for Alfresco; BPMN only, no DMN; the original team moved to Flowable |
| **Camunda 7** | also an Activiti fork; community edition reached end of life in October 2025 |
| **Camunda 8** | modern but requires a paid licence for production use |
| **Operaton** | community fork of Camunda 7; good, but its only commercial upgrade path is Camunda |
| **Flowable** | active, Apache 2.0, BPMN + DMN + CMMN, and the natural open-source relative of Alfresco/Activiti already known in the organisation, with a seamless paid upgrade if wanted |

### 2.6 bpmn.io - the editors

**bpmn.io** is the open-source toolkit (by the Camunda company, free to use commercially) that draws and
edits BPMN and DMN in a web browser. Its two libraries, **bpmn-js** and **dmn-js**, are embedded in our
React application: the *Process* and *Rules* tabs are bpmn-js and dmn-js inside our own frame, with our
own toolbar (model picker, run tests, deploy). The small "bpmn.io" watermark in the corner is a licence
condition and stays.

### 2.7 FEEL and JUEL - two expression languages, one translator

The DMN editor writes conditions in **FEEL**, the standard language. Flowable's DMN engine evaluates
conditions in **JUEL** (Java's expression language). Simple comparisons (`>= 50000000`) are the same in
both; lists and ranges are not. Rather than make analysts learn JUEL, the platform has a **translator**:
on deploy, every cell is converted (`"BB","B"` becomes `${rating == "BB" || rating == "B"}`), and a cell
that cannot be read is rejected with the rule number, column and reason. The analyst's file is stored
unchanged; the engine receives the translated copy. Analysts never see JUEL.

### 2.8 Connector, delegate, external worker

Three ways a step in a process reaches outside the engine:

- **Connector** (in this platform): a small Java class that takes variables from the case, calls a
  REST API, and writes the reply back as variables. Attached to a service task by name
  (`${crmConnector}`). Flowable calls this a **Java delegate**. The URL each connector calls is
  configuration, so the same model runs against mock systems in a demo and real systems in production.
- **External worker**: the opposite direction. The process reaches an *external worker* step and waits;
  a separate program (in any language) polls the engine for work on a **topic**, does it, and posts the
  result. Our AI agents work this way. If nobody answers within the step's timer, the process continues
  on a fallback path.
- **Expression**: for trivial steps, a one-line expression in the model itself, e.g. set a variable.

### 2.9 Forms and JSON Schema

Each user task has a **form**. Instead of hand-coding a screen per task, the form is a **JSON Schema**:
a description of the fields (name, type, allowed values, required or not) plus display hints. The UI
renders it with react-jsonschema-form using MUI components, and shows the case's relevant variables
read-only above it. Adding a field to a form is a few lines in a JSON file.

### 2.10 Straight-through processing, four-eyes, SLA, escalation

- **Straight-through processing (STP)**: a case that completes with no human touch. The settlement
  use case measures this: matched trades never create a task.
- **Four-eyes**: a second person must confirm a decision. In KYC, high-risk approvals by an analyst go
  to a senior reviewer, who can overrule.
- **SLA** (service level agreement): how long a task may wait. Modelled as a **due date**; the inbox
  and dashboard show overdue tasks.
- **Escalation**: what happens when an SLA is breached. Modelled as a non-interrupting timer that
  creates a new task for a supervisor while the original task stays open.

### 2.11 Other terms you will meet

| Term | Meaning |
|---|---|
| **Deployment** | the act of giving the engine a model; creates a new version |
| **Model registry** | the platform's table of every version ever deployed, with the author's file |
| **Tenant** | a partition in the engine; the rules test runner deploys into a throwaway tenant so tests never touch live models |
| **Async executor / job** | the engine's background worker that fires timers and runs asynchronous continuations |
| **Persona** | a demo stand-in for a logged-in user with a set of groups; replaced by real login later |
| **Mock system** | a fake external system inside the demo (sanctions list, CRM, matching engine) with deterministic, keyword-driven behaviour |
| **OIDC / Keycloak** | the login standard and open-source identity server planned for the next phase |
| **Element template** | a pre-configured step (e.g. "Sanctions screening") an analyst can drag into a diagram without knowing the technical settings; planned |

---

## 3. How the platform is built

### 3.1 The pieces

```
  Browser: platform-ui (React + MUI)                engine-service (Spring Boot 4, Java 21)
  ┌──────────────────────────────┐   REST (JSON)    ┌────────────────────────────────────────────┐
  │ Inbox + forms (RJSF)         │ ───────────────▶ │ /api/models  platform API                  │
  │ Start a case / trade replay  │                  │   validate · translate · test · deploy     │
  │ Process editor (bpmn-js)     │                  │   model registry                           │
  │ Rules editor (dmn-js)        │                  ├────────────────────────────────────────────┤
  │ Dashboard (MUI X Charts)     │                  │ Flowable 8 engines: BPMN · DMN · CMMN      │
  │ Model registry               │                  │   /process-api  /dmn-api  /external-job-api│
  └──────────────────────────────┘                  ├────────────────────────────────────────────┤
                                                    │ Connectors  →  REST  →  systems            │
  agents (Python)                    poll / complete│ Mock systems  /mock/**                     │
  ┌──────────────────────────────┐ ◀──────────────▶ └──────────────────────┬─────────────────────┘
  │ document review agent        │                                         │ JDBC
  │ settlement repair agent      │                                         ▼
  │ LLM: Claude / Ollama / none  │                          Database: H2 file (demo) → PostgreSQL / Oracle
  └──────────────────────────────┘                          engine tables + platform_model_version
```

### 3.2 engine-service (Java)

One Spring Boot application that embeds Flowable and adds the platform's own logic.

| Package | Responsibility |
|---|---|
| `decisions` | `FeelUnaryTests` and `DecisionTableTranslator` (FEEL → JUEL), `DecisionService` (validate, sandbox-test, deploy) |
| `processes` | deploy BPMN files and register the version |
| `registry` | `platform_model_version` table: every version with source and deployed XML |
| `models` | the REST controller for `/api/models` |
| `connectors` | `RestConnector` base class and one small class per system (sanctions, PEP, adverse media, CRM, limits, trade matching, SSI) with URLs from configuration |
| `mocks` | `/mock/**` endpoints standing in for external systems during the demo |

Flowable itself contributes the standard REST API: `/process-api` (deployments, instances, tasks,
variables, history), `/dmn-api`, `/cmmn-api`, `/external-job-api` (for agents).

The database: Flowable creates and owns its tables (`ACT_*`, `FLW_*`). The platform adds one table.
Locally the database is an H2 file (no installation); the `postgres` profile switches to PostgreSQL by
setting four environment variables. Oracle and SQL Server are supported by Flowable with a driver change.

### 3.3 platform-ui (React + MUI)

A single-page application built with Vite and TypeScript. It has no server of its own; in development
Vite proxies API calls to the engine so there is no cross-origin configuration.

| Screen | How it is made |
|---|---|
| **Inbox** | `WorkInbox` from `@orchestration/dashboard`: the persona's tasks in a grid; opening one shows `TaskForm` from `@orchestration/forms` (its variables, queues and the form its step names) |
| **Start** | one tab per process that has a start form; the settlement tab also has *Replay trade feed* |
| **Process** | `bpmn-js` Modeler in a `<div>`, with a small **Flowable extension** we wrote so Flowable-specific attributes (candidate groups, form keys, connector names) survive editing; a **properties panel** (our own MUI component, section 3.6) shows and edits the selected element; platform entries in the palette; badges on system steps; *Check* validates; *Deploy* validates again and posts the XML to `/api/models/processes` |
| **Rules** | `dmn-js` Modeler opened directly on the decision table; *Run tests* posts the current table plus the saved test cases; *Deploy* posts to `/api/models/decisions` and reports how many cells were translated |
| **Dashboard** | `ProcessDashboard` from `@orchestration/dashboard` (one snapshot of engine queries, AG Grid tables, MUI X Charts), the view and the open case in the URL; *Settings* edits the process's dashboard settings |
| **Models** | one row per model of the project with its versions folded underneath, filters and search; *Load the demo models* |
| **Projects** | the projects with their counts; create, rename, delete an empty one |

The forms renderer, the inbox and the dashboards live in `packages/` and are used by the platform exactly as
an application uses them (section 3.22); `platform-ui` adds the designers, the editors and the registry.

Design decisions that matter for a bank:

- **Theme isolation.** Every colour, radius and font comes from `src/theme/theme.ts`. Replacing that
  file with the organisation's MUI design-system theme re-skins the whole application. The form library
  and the charts both use MUI, so they follow.
- **Forms from schema.** `usecases/*/forms/*.form.json` describe every screen; the renderer is generic.
- **Use-case catalogue.** `src/usecases/catalog.ts` lists the processes, rules tables, test cases and
  forms of each use case. Adding a use case means adding files and one entry.

### 3.4 agents (Python)

Two agents, one shared 100-line client (`flowable_worker.py`) for the external-worker API:

- `document_review_agent.py` (topic `ai-document-review`): checks the KYC document set against what an
  entity type requires; optionally asks an LLM for a written summary and concerns.
- `settlement_repair_agent.py` (topic `ai-settlement-repair`): proposes how to fix a settlement break
  from a playbook; optionally refines it with an LLM.

Guardrails built in: a model can lower a confidence score but never raise it above the deterministic
check; an agent's answer only ever feeds a rules table or a person; every agent step has a timer that
routes to a human if the agent is slow or down. The LLM provider is an environment variable: the Claude
API, a local model through Ollama, or none (deterministic only), so an internal LLM gateway is a
one-line change.

### 3.5 Data flow of one change by an analyst

1. Analyst edits a rules table in the browser.
2. **Run tests**: the table and its saved cases go to the engine; the platform deploys the table into a
   throwaway tenant, evaluates every case, deletes the tenant, returns pass/fail per case.
3. **Deploy**: the platform translates FEEL to JUEL, rejects unreadable cells with their location,
   deploys, and records version *n+1* in the registry with the original file.
4. The next case that reaches the business rule task uses version *n+1*. Cases already past that step
   are unaffected; cases started earlier but not yet at that step also pick up *n+1* (rules are resolved
   at evaluation time).

### 3.6 The properties panel: editing a step without XML

Open the **Process** tab and click any box, arrow or event. The panel on the right shows what that
element does, in business language, and every change is written straight into the diagram (undo with
Ctrl+Z as usual). Click the empty canvas to see the process itself.

| When you click | You can see and set |
|---|---|
| the empty canvas | process name, key, who may start it |
| a start event | the start form |
| a human task | the form, the queue (a group from the directory, with who is in it; or `${variable}` when a rules table decides), due in (minutes/hours/days), priority, an optional assignee (a person, `${initiator}`, or a variable) |
| a rules task | the rules table (drop-down of deployed tables), what it reads and writes, and an *Open table* button that jumps to the Rules tab |
| a connector | the connector (Java connectors from the engine and HTTP connectors defined under Data) with the case data it reads and writes; *Connectors…* opens the definitions |
| an AI agent task | the agent (drop-down of configured agents), what it reads and writes, and a reminder to add a timer fallback |
| a call to another process | the process to call, whether to pass all case data, and the results to copy back |
| an arrow leaving a decision | *Otherwise path* on/off, or a condition built as *field - operator - value* (the field is picked from the process's data, with a warning when it does not exist yet); *Write an expression instead* for anything more complex |
| a decision (diamond) | the otherwise path and a summary of every outgoing path's condition |
| a timer | how long it waits, and whether it stops the step or runs alongside it |
| an error on a step | the error code to catch (empty = any) |
| a message event | the message name the case waits for, and whether it stops the step |
| a group of steps (sub-process) | name, and *Repeat for each item of a list* |
| any task | *Repeat for each item of a list*: the list, the item's name, all at once or one after another, an optional stop condition |
| an end event | plain end, or end with an error code |

Every element also has *Notes for the team* (BPMN documentation) and an **Advanced** section showing the
raw Flowable attributes for developers. System steps carry a badge (*Rules*, *Connector*, *AI agent*,
*Set data*, *Process*) because Flowable draws all of them as the same gear icon. The palette's lower group
adds a *Human task*, *Rules task*, *Connector*, *AI agent task* or *Call process* with the right settings
already in place.

**Check** (and every Deploy) runs the platform's validation: a start and an end; every step connected;
human tasks with a form and a queue; rules tasks naming a deployed table; connectors and agents that exist;
agent tasks with a timer fallback; each path out of a decision with a condition or marked as otherwise;
timers with a duration; called processes that exist; repeated steps with a list; message events with a
name. With the process's data catalogue it also warns when a rules table reads data nothing earlier
provides, when a parallel join waits on a failure-only path, and when a condition, queue or due date names
a field nothing sets. Problems appear under the diagram in plain language; clicking one selects the
element. Errors block deployment, warnings do not.

The **Data** button opens the case data catalogue under the diagram (section 3.12): every field, who sets
and reads it, and whether it exists at the selected step.

How it works: the panel listens to bpmn-js selection and change events and writes through its modelling
service, so the XML, the undo stack and the diagram stay consistent. Drop-downs are fed by
`/api/catalog/connectors` (every connector bean describes what it reads and writes),
`/api/catalog/agents` (from `platform.agents` in `application.yml`) and the model registry. The same
validation runs from the command line, `npm run validate -- <file>`, so files written by hand or by an
AI assistant are checked the same way; the repository also carries a Claude Code skill
(`.claude/skills/bpmn-authoring/SKILL.md`) that teaches an assistant the platform's conventions, the exact
XML shapes, and the validate-test-deploy loop.

### 3.7 The case monitor: every case, its form and its actions in one place

The **Dashboard** tab shows, under the figures, a table with one row per case: subject (client name,
trade id, or the case reference), process, when it started, the current step, which queue it is waiting
on and who has picked it up, the due date, and a status:

| Status | Meaning |
|---|---|
| Waiting on a person | a task sits in a queue or with a person |
| Waiting on a system or agent | a connector, a rules table, an AI agent or a timer is in progress |
| Running | between steps |
| Suspended | paused by a supervisor; nothing runs until it is resumed |
| Completed | reached an end event |
| Cancelled | stopped by a supervisor, with a reason kept in history |

Overdue cases are flagged in red. Filter by process, by status (open, waiting on a person, waiting on a
system, overdue, suspended, completed, cancelled, all) or by text (client, trade, step, queue). Sub-cases
such as a KYC review are folded into their parent.

Click a row and the case opens on the right with four tabs:

- **Overview**: the diagram of the exact version the case runs on, with finished steps in green and the
  current step in blue, and *What happened*: every step with its time, who did it and how long it took;
  steps of a sub-case are listed indented under the calling step.
- **Form**: the task waiting on a person, rendered with the same form the inbox uses and pre-filled with
  the case data. It can be completed right there when the current persona belongs to the task's queue;
  otherwise the panel says which queue it sits in.
- **Data**: every variable of the case.
- **Actions** (supervisor personas): assign the task to a named user or put it back in the queue, change
  its due date, suspend or resume the case, cancel it with a reason, and *move to another step* to
  correct a case that went the wrong way.

Underneath: the historic process-instance query with variables included (one call for the whole table),
the unfinished historic activities (one call for every current step), the runtime task list with its
candidate groups, and the task and process-instance endpoints for the actions. The diagram comes from
the deployed definition's own XML, so an old case still shows the version it started on.

### 3.8 New processes and rules tables, drafts, and files from other tools

**New.** In the Process tab, **New** asks for a name (the key is derived, for example
*Limit breach escalation* becomes `limitBreachEscalation`) and a starting point: *one human task*,
*rules then route* (start, rules task, decision with two paths to two human tasks) or *empty*. The
diagram opens with the "Not saved yet" chip, the problems list says what is still to choose, and the
panel is where you choose it. In the Rules tab, **New** creates a table with one input, one output and
one row, ready to be renamed and filled.

**Drafts.** **Save draft** stores the current model in the registry with status *Draft* (one draft per
model), without deploying it. Nothing runs on a draft: cases keep using the deployed version. Reopening
the model, in the editor or from the Models page, opens the draft. **Deploy** promotes it: the draft
disappears and version *n+1* appears. *File → Discard draft* returns to the deployed version. The chip
next to the title always says where you are: *Not saved yet*, *Draft, never deployed*, *Draft (deployed
version n exists)*, *Deployed version n*, plus *unsaved changes* while you edit.

**Files from other tools.** Analysts who prefer another modeller can work there and bring the file
here: any tool that writes standard BPMN 2.0 or DMN 1.3 XML will do. *File → Import* opens a `.bpmn` or
`.dmn` file in the editor; the platform reads the key and name from the file, and if the key already
exists the file becomes the next version of that model. *File → Export* downloads the current diagram.
On the Models page, **Upload BPMN / DMN files** saves several files as drafts in one go, and every row
has *Open* (in the right editor) and *Download*. Files from other tools carry their own dialect for the
engine-specific settings (Camunda's `camunda:` attributes, for example): the diagram and the standard
parts open as they are; the queue, form, rules table, connector or agent of each step are set in the
panel, and *Check* lists what is still missing before the file can be deployed.

**Finding, ordering and deleting.** The *Process*, *Rules table* and *Form* lists on the three editors, and
the long lists in the properties panel (the form or rules table of a step), are search boxes: type any
part of the name or key. The most recently saved or deployed model is on top, so what you are working on
is the first entry; models nobody has changed since the bundled demo files come after. A model made in
the platform shows a trash icon in the list: it asks first, then removes every version and the draft and
the deployments in the engine. A process with running cases refuses (finish or cancel them first); the
bundled demo models cannot be deleted. Switching to another model while the current one has unsaved
changes asks whether to stay or discard them. Underneath: `DELETE /api/models/{type}/{key}` (add
`?cascade=true` to also remove running cases, which the check scripts use to tidy up after themselves).

**Start tab.** The Start tab now lists every deployed process that has a start form, read from the
deployed files, so a process created or uploaded here can be started without any change to the UI. If a
process names a form the platform does not have yet, the case starts with a minimal form (subject and
note) until the form exists; forms stored in the platform are the next step of the plan.

Underneath: registry rows with status `DRAFT` and version 0, one per model; `POST /api/models/drafts`
works out the type, key and name from the file; `GET /api/models/{type}/{key}/working-copy` returns the
draft, else the latest deployed file, else *none*; `GET /api/models/start-forms` reads the start events
of the newest deployed processes.

### 3.9 The form designer

The **Forms** tab is where the screens people fill in are made, without JSON. Pick a form or press
**New** (name and key, like a process). The page has three panes: the **controls** on the left, the
**canvas** in the middle, which is the live form itself, and the **properties** of whatever is selected
on the right. Nothing is a mock-up: the canvas renders the same components the inbox uses.

- **Canvas**: click a control to add it at the end, or drag it onto the canvas where it should go: a
  line between rows shows where a new row would start, a bar at the left or right of a field shows that
  the control would share that row. Rows are a 12-unit grid: drag the right edge of a field to change
  its width, or pick a width in the properties (full, three quarters, two thirds, half, third, quarter).
  Drag fields between rows, into sections and tabs. Select anything to edit it; **Delete** removes it,
  **Ctrl+D** duplicates it, **Ctrl+Z / Ctrl+Y** undo and redo. The width buttons show the form as a
  desktop, laptop, tablet or phone would, scaled to fit the screen.
- **Design / Test**: Design is for arranging; Test fills the form in exactly as the inbox would, with the
  sample values of the case variables (see *Variables*), and *Submit (test)* shows the case data a
  submission would produce. Nothing is sent anywhere.
- **Layout**: a **Section** groups rows under a title, optionally collapsible; **Tabs** hold several pages
  of rows, each tab with a name and a visibility rule, and a badge counts the fields with errors in a tab
  when a submission fails. Sections and tabs nest. A form can **open as a side panel** (default) or as a
  **full page**: the inbox then gives it the whole screen.
- **Controls**. *Inputs*: text, long text, number (or a slider), amount (thousands separators, decimals,
  a currency code or `{{currency}}` for the case's own), percentage (stored as the number shown), date,
  date & time, time, yes/no (tick box or switch). *Choices*: choice (drop-down, radio buttons or a row of
  buttons), several choices (tick boxes), **autocomplete** (type to search a list typed in, a case
  variable holding the options, or a **lookup** served by the platform: countries, currencies, entity
  types, counterparties, instruments, books, legal entities, document types, and whatever a deployment
  configures; one value or several; free text allowed or not), **tree** (pick one or several nodes of a
  hierarchy: desks and books, legal entities, from a lookup, a variable or options typed with a parent),
  **decision buttons** (Approve / Reject / ... with a colour each; a click sets the decision and submits
  the form). *Rich*: **rich text** (a real editor; the stored value is HTML), **table** (a few rows with
  typed columns: text, number, amount, date, yes/no, choice from options or a lookup; totals under the
  table; minimum and maximum rows), **data grid** (for many rows: sort, filter, resize, edit in place,
  select rows to remove, totals pinned at the bottom), **repeating group** (a small form repeated per
  item, for example per beneficial owner), **calculated** (a FEEL expression recomputed as values are
  typed: `sum(allocations.amount)`, `quantity * price`, `if riskRating = "HIGH" then "Senior" else
  "Analyst"`), **file upload** (one or several files, dropped or chosen, with accepted types and a size
  limit; the bytes go to the engine at once and the case keeps a record `{ fileId, name, size,
  contentType, url }` per file, shown as a link wherever the variable is displayed). *Display*: read-only
  value (any case variable, formatted as an amount, percentage, date, yes/no or structure; files as
  links), case details (several variables as a table), text block (Markdown with `{{variable}}`), note
  (information, warning or error, with a visibility rule), **link** (a URL carrying case values,
  `https://crm.example.com/clients/{{counterparty.value}}`, as text or a button, disabled while a value
  it needs is empty), **action button** (never submits: *open a link*, *call a data source and fill
  fields* with parts of the reply, for example "Refresh exposure" reading the CRM record into
  `currentExposure`, or *download a file* held in a variable; with an optional icon), divider, spacer.
- **Where options come from**: every choice control (drop-down, radio buttons, tick boxes, autocomplete,
  tree, choice columns of a table) takes its options from one of three places: a list **typed in the
  designer**; a **case variable** holding the options (a list a connector or an earlier step put in the
  case, so the choices are per case); or a **data source** (section 3.10): master data from an API or a
  list defined once, shared by every form. A data source whose URL has a parameter (the accounts *of a
  client*) becomes a **dependent drop-down**: the field settings say which variable or field fills the
  parameter, and the list reloads when it changes. An autocomplete can **store the whole record** the
  API returned, so later steps and read-only values use `counterparty.country` or `counterparty.lei`.
- **Field settings**: label, the technical **field name** (the case variable the field reads and writes:
  the properties say whether that variable already exists and where it is set, or whether this form
  creates it), type, width, options (`VALUE | Label`), default, help, placeholder; **Validation**:
  minimum and maximum, length limits and a pattern for text, row limits for tables.
- **Rules**: every field, section, tab and note has four rules: **visible**, **required**, **read-only**
  and **disabled**. Each is *always / never*, or *when a condition holds*. A condition is built as
  *variable · operator · value* (equals, is not, is one of, greater than, has a value, ...), several
  joined with and / or, or written as a **FEEL** expression (the language of the rules tables and the
  path conditions): `riskRating = "HIGH" and not(sanctionsHit)`, `count(owners) > 3`. Conditions see
  the case variables and the values typed into the form, and react as the person types. The canvas
  applies them to the sample values and dims what they would hide; a hidden field is neither validated
  nor submitted.
- **Variables**: the designer knows which case variables exist. The **Variables** panel under the canvas
  lists them *as seen from the step that shows the form* (a form used by several steps lets you pick;
  a start form sees nothing yet): the variable, its type, what sets it (a start or task form, a rules
  table's output, a connector, an AI agent, a *set case data* step, a sub-process, the calling process),
  whether it **exists by this step** on some path of the process, how **this form** uses it (a field
  that edits it, shown or in a rule), in how many of the latest real cases it was **seen**, and its
  **sample value** for the canvas and Test mode, editable. Warnings point out variables the form uses
  that nothing sets before that step, and fields whose type differs from where the variable is set.
  From a row: show the variable as a read-only value, add it to the case details, or add a field that
  edits it. The same catalogue feeds the pickers for field names, conditions and case details.
- **Save draft / Publish** work as for processes. A published form is picked up immediately by the inbox,
  the Start tab and the case monitor, including by tasks of cases that were already running, because
  forms are looked up by key when a task is opened. It appears in the *Form* drop-down of every human
  task and start event in the process editor, where **Open form** jumps to it in the designer. Versions
  are kept in the registry with the author's file. The demo use cases run on the same forms: *Deploy all
  demo models* publishes them, and editing one of them in the designer changes what those cases show.
- **Gallery**: three demo forms show every control and layout on capital-markets screens: a **trade
  ticket** (tabs for trade, allocations, settlement and review; instrument and counterparty lookups,
  amount in the case currency, a calculated notional, a tree of books, an allocations data grid with
  totals and an error note when the quantities do not add up, fees as a repeating group, decision
  buttons), a **full client onboarding intake** (collapsible sections, entity type and country lookups,
  beneficial owners with a calculated ownership total that must reach 100 %, documents from a lookup,
  a legal-entity tree) and a **credit memo** (a facilities table with totals, a calculated total limit, a
  risk-score slider, a covenant switch that reveals a required explanation, a rich-text narrative, a
  recommendation whose conditions appear only when chosen). The **KYC analyst review** of the onboarding
  demo uses the same means: client details, notes that appear on a sanctions hit or when enhanced due
  diligence applies, screening and document tabs of read-only values, and decision buttons.
- **JSON**: the same form as JSON Schema plus display hints, for developers and for forms that use
  settings the designer does not offer (nested objects, patterns beyond one field, custom widgets). Such
  forms open in JSON mode automatically. *File → Import / Export* exchange `.form.json` files, and the
  Models page upload accepts them too.

### 3.10 Data sources

The **Data** tab is where master data for form controls is set up: the lookups a drop-down,
autocomplete, tree or table column picks from by name. Built-in lists (countries, currencies, entity
types, counterparties, instruments, books and desks, legal entities, KYC document types) and sources
configured in `application.yml` are shown read-only; sources defined here are saved in the platform and
usable at once. A source is either a **static list** (`VALUE | Label | PARENT`, the third part nesting
an entry under another for hierarchies) or a **REST API**:

- **URL template**: `{q}` is the text typed so far (the API searches; without `{q}` the engine filters
  the reply), `{parent}` the parent entry of a hierarchy, `{self}` this engine service, and any other
  `{name}` a **parameter** the control fills from the case or another field, for example
  `https://crm/clients/{clientId}/accounts`. GET by default; POST with a JSON body template.
- **Headers**: `Authorization: Bearer {env:CRM_TOKEN}`; `{env:NAME}` is read from the engine's
  environment at call time, so secrets are never stored with the definition. The engine makes the
  call, server to server; the browser never sees the URL or the credentials.
- **How to read the reply**: press **Try it** and the reply is shown as it came, the fields of its
  first item are listed, and the **value field** (stored in the case), **label field** (what people
  see) and **parent field** are picked from them. The **items path** (`data.items`) says where the list
  is when the API wraps it; the engine otherwise takes the root array or the first array inside the
  reply. Every field of an item travels with the entry, so "store the whole record" on an autocomplete
  puts the whole item into the case variable. Replies are cached for the configured seconds.
- The demo configures four sources against the mock systems of the engine (`platform.lookups` in
  `application.yml`): **CRM clients** (a plain array, searched), **accounts of a client** (a dependent
  list with a `{clientId}` parameter), **issuers** (a reply wrapped in `data.items` with an API-key
  header) and **relationship managers** (an HR directory filtered by role). The gallery trade ticket
  uses the first two (counterparty from the CRM with the whole record kept; a settlement account
  drop-down depending on it), the onboarding intake the HR directory, the credit memo the issuers.

Underneath: `GET /api/lookups` lists the sources with their parameters, `GET /api/lookups/{name}?q=&p.<param>=`
searches one, `GET /api/lookups/{name}/definition`, `PUT /api/lookups/{name}`, `DELETE` and
`POST /api/lookups/preview` serve the Data tab; saved definitions live in the `platform_lookup` table.

Underneath: forms are `FORM` rows in the same registry as processes and rules tables (`/api/forms`
lists the newest published version of each, `POST /api/forms` publishes; drafts go through
`/api/models/drafts`). The designer's tree of rows, sections and tabs is converted to JSON Schema and
back; the layout is `"ui:layout"` (version 2: blocks of rows, sections and tabs, cells with a span out of
12 and display cells) in the display hints, rules are `"ui:rules"` on a field or `rules` on a block,
each a FEEL expression evaluated in the browser by `feelin`, calculated fields are `"ui:widget":
"calculated"` with an expression. Controls are named in the uiSchema (`amount`, `percent`, `dateTime`,
`toggleButtons`, `switch`, `range`, `richText`, `decisionButtons`, `calculated`; fields `autocomplete`,
`choice` (drop-down, radio or tick boxes from a variable or a data source), `tree`, `grid`, `dataGrid`,
`repeating`; `ui:options.source` / `lookup` / `variable` / `params` / `storeRecord` say where options
come from) and mapped to components in
`packages/forms/src/widgets/index.ts`: rich text is mui-tiptap by default and CKEditor 5 with
`VITE_RICH_TEXT_EDITOR=ckeditor` (licence key in `VITE_CKEDITOR_LICENSE_KEY`), the data grid is AG Grid
Community, the tree is MUI X Tree View, the pickers MUI X Date Pickers; a different component for any
control registers under the same name. Lookups come from `/api/lookups` (built-in reference data plus
`platform.lookups` in `application.yml`: static lists or REST calls with `{q}`), observed variables from
`/api/processes/{key}/variables`, and the variable catalogue is computed in the browser from the
deployed BPMN, DMN and forms (`platform-ui/src/forms/variables/variableCatalog.ts`). The renderer is
the same react-jsonschema-form component the forms library exports (`SchemaForm` in `packages/forms`); a different renderer implements the same props (`FormRendererProps`).

---

### 3.11 BPMN building blocks, with examples

Everything the platform lets you draw, what it means for the case, how to add it, and what the panel
asks. Examples point at the shipped processes (**Process** tab) so you can click them.

| Block | What it means for a case | How to add it | The panel asks | Example |
|---|---|---|---|---|
| **Start** (thin circle) | Where a case begins. A start form makes the process startable from the **Start** tab. | Palette circle, or the template | *Start form*; or *Starts every* when it is a timer start | *Credit limit request*: start form `credit-limit-request` |
| **Human task** | A person completes a form; the task waits in a queue until then. | Palette, lower group (person icon) | *Form*, *Queue (group)*, *Due in*, *Priority*, *Assign to one person*, *Repeat for each item* | *Assess the request* |
| **Rules task** | Runs a rules table (DMN) and stores its outputs as case data. | Palette (table icon) | *Rules table*; shows *Reads* / *Writes* | *Grade the risk* → `riskGrade` |
| **Connector** | Calls another system (a Java connector or an HTTP connector defined under Data) and stores the reply. | Palette (gear icon) | *Connector*; shows *Reads* / *Writes*; *Connectors…* opens the definitions | *Sanctions screening* |
| **AI agent task** | Hands the case to an agent (an external worker); add a timer so a person takes over if it is slow. | Palette (**AI**) | *AI agent*; reminder to add a timer | *AI document review* in *KYC Review* |
| **Set case data** | Writes a field without calling anything: a fixed value, a copy, a generated reference, a text with case values, today's date, append to a list. | Palette gear → *What this step does* → *Set case data* | *How the value is made*, the field, and what it needs | *Assume no adverse media* → `adverseMediaScore` = 0 |
| **Call process** | Runs another deployed process as a sub-case and waits for it. | Palette (plus-in-a-box icon) | *Process to call*, *Pass all case data*, *Results to copy back* | *Corporate Client Onboarding* calls *KYC Review* |
| **Group of steps** (sub-process) | A box with its own start and end; the steps inside run as a unit. Repeat the whole group for each item of a list. | Palette (expanded box icon); draw steps inside | name, *Repeat for each item* | one draft per criteria section (planned use case) |
| **Decision** (X diamond) | Exactly one outgoing path is followed: the first whose condition holds, else the *otherwise* path. Also merges paths: several in, one out, no condition. | Palette lower group (X) | on each outgoing arrow: *field · operator · value*, or *Otherwise path* | *Outcome?* after the assessment; *Adverse media done* as a merge |
| **Parallel** (+ diamond) | All outgoing paths run at once; the matching + waits for every incoming path before continuing. | Palette lower group (+) | nothing (a name helps) | *Screen both at once* / *Screening done* |
| **Inclusive** (O diamond) | One **or more** paths whose conditions hold; the matching O waits for the ones that were taken. | Wrench on a gateway → *Inclusive gateway* | conditions as for a decision | - |
| **Timer on a step** | After a duration: either stop the step and follow the path (a fallback) or keep it and also follow the path (a reminder, an escalation). | Drag the double circle onto a step's border, wrench → *Timer boundary event* | *After*, *When the time is up* | *Overdue* on *Assess the request* (3 minutes, keep the step) |
| **Error on a step** | When the step fails (a connector raises `CONNECTOR_FAILED`, an end-with-error inside a sub-process), follow this path instead. | Double circle on the border, wrench → *Error boundary event* | *Error code* (empty = any error) | *Search failed* on *Adverse media search* |
| **Message on a step / Wait for a message** | The case waits for a message by name: a pause, "documents received", a regeneration. Sent from the Dashboard (*Send "name"*), by another system (`POST /api/cases/{id}/messages/{name}`), or by a connector. | Double circle (on a border, or in the flow), wrench → *Message …* | *Message name*, *When the message arrives* | the test `CasesIT.aCaseWaitingForAMessage…`; planned use case: *pause* |
| **Wait (timer)** | The case pauses for a duration in the flow. | Double circle in the flow, wrench → *Timer intermediate catch event* | *Wait for* | - |
| **End** | The case (or that branch) ends; with *End with an error* it raises an error a caller can catch. | Palette thick circle | *End with an error*, *Error code* | *Approved*, *Declined*, *Chased* |
| **Path** (arrow) | The order of steps. Out of a decision it carries a condition or is the otherwise path. | Drag from the arrow icon of a selected element | condition builder | *Within appetite*: `withinAppetite` *is yes* |

Pitfalls Check catches: a step that leads nowhere; a human task with no form or queue; a rules task whose
table reads data nothing earlier provides (the wrong table picked); a parallel join fed by a path that
only runs when a step fails (it would wait for ever; merge with an X first); a condition, queue or due
date that names a field nothing sets (a typo); a repeated step with no list; a message event with no name;
and anything drawn that the platform does not model yet (section 3.16).

### 3.12 Data in a case: the kinds of variables and where they come from

A **case** carries named values, its **case data** (Flowable calls them process variables). Every step
reads and writes them, and the **Data** button in the process editor lists them: which step sets each,
which steps read it, and whether it exists yet when the selected step runs. The same catalogue feeds the
field pickers in conditions, Set case data, the repeat list and the assignee.

| Kind | Where it comes from | Scope | How you see it |
|---|---|---|---|
| **Start form fields** | What the person typed to start the case; the form's fields *are* the first case data. | the whole case | Data panel: *set by* the start form; Dashboard → *Data* |
| **Task form fields** | What a person typed on a task form. A field named like existing case data starts with the current value and overwrites it when the task is completed. | the whole case | *set by* the task |
| **Rules outputs** | The output columns of a rules table. | the whole case | *set by* the rules task |
| **Connector / agent results** | What a system or an agent returned, mapped field by field. | the whole case | *set by* the connector or agent |
| **Set case data** | A step that computes a value (section 3.13). | the whole case | *set by* the step |
| **Engine-provided** | `initiator` (who started the case, section 3.15); inside a repeated step the current item (`facility`, …) and `loopCounter`, `nrOfInstances`, `nrOfCompletedInstances`, `nrOfActiveInstances`. | case / the repeated step only | *set by* "Engine" |
| **Item of a repeated step** | Each copy of a repeated step sees one item of the list under the name you chose. What a repeated human task writes stays with its copy; to keep results, append them to a list with Set case data, or read them in a step that follows. | the copy | greyed "not yet at this step" elsewhere |
| **Sub-case data** | A called process starts with what its caller passes (*Pass all case data*, or named fields) and gives back the *Results to copy back*. | the sub-case; copied back on completion | *set by* the call step |
| **Form-only values** | Calculated fields and read-only displays on a form are derived on the screen; a calculated field *is* submitted (it is a data field), a display is not. | the form | Variables panel of the form designer |
| **Records** | An autocomplete with *Store the whole record* keeps `{ value, label, …every field of the source }`; later steps read `counterparty.country`. Files are records too: `{ fileId, name, size, contentType, url }`. | the whole case | shown as a structure; dotted paths in rules, templates and the Data panel |

Conventions: `camelCase` names; one meaning per name across the process (`riskGrade` is always the
table's grade); rules table outputs named like the variable they become; codes in `UPPER_SNAKE`
(`APPROVE`, `CREDIT_COMMITTEE`). Case data is kept for the life of the case and in history afterwards
(Dashboard → the case → *Data*); the engine's history endpoint `GET /api/processes/{key}/variables`
shows what real cases carried, which the Data panel uses as sample values.

### 3.13 Expressions: FEEL in rules and forms, `${…}` in the process

Two small languages appear, in different places, and the screens write both for you.

| Where | Language | Written by | Example |
|---|---|---|---|
| Rules table cells | **FEEL** (unary tests) | you, in the table | `"AAA","AA","A"` · `>= 50000000` · `[10000000..50000000)` · `-` |
| Form rules (visible / required / read-only / disabled) and calculated fields | **FEEL** (expressions) | the rule builder, or typed | `creditDecision = "REQUEST_INFO"` · `sum(facilities.limit)` · `requestedAmount > currentExposure * 2` |
| Path conditions, queues, priorities, due dates, Set case data | **JUEL** `${…}` | the condition builder, the Set case data kinds, the pickers | `${withinAppetite}` · `${approverLevel}` · `${riskRating == 'HIGH' ? 80 : 50}` |

You rarely type `${…}` yourself. The **condition builder** turns *field · operator · value* into it; the
**queue** field accepts `${variable}` when a rules table decides the queue; **Set case data** offers kinds
in plain words and shows the expression behind them under *An expression (advanced)*:

| Kind | What you fill in | The expression it writes |
|---|---|---|
| A fixed value | `APPROVE`, `0`, `true` | `${execution.setVariable('x', 'APPROVE')}` |
| Copy from another field | `seniorDecision` | `${execution.setVariable('kycDecision', seniorDecision)}` |
| Generate a reference | prefix `CR-` | `${execution.setVariable('caseReference', 'CR-'.concat(execution.getProcessInstanceId().substring(0, 8).toUpperCase()))}` → `CR-3F2A9C1B` |
| Text with case values in it | `Credit {{requestedAmount}} for {{counterparty.label}}` | `${execution.setVariable('subject', text.fill('Credit {{requestedAmount}} for {{counterparty.label}}', execution))}` |
| Today's date / the time now | - | `${execution.setVariable('receivedOn', dates.today())}` |
| Append to a list | `decisionComments` | `${execution.setVariable('notes', lists.append(execution.getVariable('notes'), decisionComments))}` |

`dates`, `text` and `lists` are small helpers in the engine (`expressions/ExpressionHelpers.java`); a
developer can add more the same way (a Spring bean is visible to expressions by its name). Rules of
thumb: compare codes with `==` and quotes (`${kycDecision == 'APPROVE'}`); a yes/no field stands alone
(`${withinAppetite}`); `&&` and `||` combine; paths into records use dots (`${counterparty.country}`).
Check warns when an expression names a field nothing in the process sets, which is almost always a typo.

### 3.14 Connectors and data sources: calling other systems

Two things call APIs, for two different moments:

| | **Connector** | **Data source** |
|---|---|---|
| Runs | as a **step of the process**, in the engine, when the case reaches it | when a **form control** needs options, or when an **action button** is pressed; the browser asks the engine, the engine calls the API |
| Reads | case data (`{clientId}` in the URL, headers or body) | the text typed (`{q}`), a parent entry (`{parent}`), fields of the form (`{clientId}`) |
| Writes | case data, field by field from the reply (`crmSector = [0].sector`) | the options of the control; with an action button, fields of the form; with *Store the whole record*, the record |
| Fails | raises an error the model can catch (an error event on the step → a fallback path), or carries on if the definition says *skip* | the control shows no options |
| Defined | **Data → Connectors** (HTTP, no code) or in Java by developers (`connectors/*.java`, listed read-only) | **Data → Data sources** (REST or a static list) or `platform.lookups` in `application.yml` |
| Audited | yes: the step appears in the case's timeline with its outcome | no: it is a read, nothing is stored |

Both kinds are configured the same way: a URL template, headers (`Authorization: Bearer {env:CRM_TOKEN}`
reads a secret from the engine's environment, so nothing secret sits in a definition), an optional JSON
body, and **Try it**, which calls the real API with sample values and shows the reply so you can pick the
fields to map by clicking them. `{self}` is this engine (the mock systems, for demos). Credentials never
reach the browser: every call is made by the engine.

When to use which: the process needs the result to decide or to record it → connector (it is part of the
case and of its audit trail). A person needs to pick from, or refresh, master data while filling a form →
data source, or an action button calling it. A connector can also *push* (POST a booking); a data source
only reads.

Developers: a Java connector extends `RestConnector` (label, reads, writes, request, response); it is
listed automatically. Use one when the call needs logic an HTTP template cannot express (signing,
pagination, several calls). Everything else is an HTTP connector defined in the UI; both end up as a
service task with `flowable:delegateExpression` (`${name}` for Java, `${httpConnector}` plus a field
`connector` naming the definition for HTTP).

### 3.15 People, queues and groups

A **queue** is a group: a human task says which group may pick it up (*Queue (group)*), and the inbox of
everyone in that group shows the task. **Pick up** takes the task for yourself (it shows *yours* for you
and *Chen is on it* for the others, who can still complete it or ask); **Put back in the queue** releases
it. A task can instead be **assigned to one person**: someone from the directory, `${initiator}`
(whoever started the case) or `${variable}` holding a user id. A queue set to `${approverLevel}` is
decided by a rules table.

Groups and people come from the **directory** (`platform.directory` in `application.yml` for now; a
corporate directory, Keycloak or Active Directory, later). The panel shows what a group does and who is in
it, so you see the task will reach someone. The persona switcher at the top right lists the directory's
users; the engine records the current user as the case's initiator and as the assignee on pick up.

**Queues vs Active Directory groups.** Keep queues as a small, stable set of **roles** (ten to thirty:
*Credit analysts*, *Directors*, *Settlement operations*), each mapped to one AD group in the directory
sync. Do not create one AD group per process step: steps change weekly, AD groups take tickets and weeks,
and routing then happens by renaming groups instead of by rules. Dynamic routing belongs in rules tables
(`${approverLevel}`), personal assignment in `${initiator}` and "same analyst" patterns, and four-eyes in
a rule ("the confirmer is not the recommender"). The mock here keeps the mapping in a yaml file; in an
enterprise the same table lives in the directory sync.

### 3.16 What the modeller supports, and what not yet

Supported (panel, Check and the guide): start and end (plain, timer start, end with error); human task;
rules task; connector (Java and HTTP); AI agent task; Set case data; call process; group of steps
(sub-process), each repeatable for each item of a list; decision, parallel and inclusive gateways; timer,
error and message events on steps and in the flow; conditions and the otherwise path; documentation notes.

Not yet: signal, escalation, compensation, conditional and link events; message start / throw / end
events; event-based and complex gateways; event sub-processes, transactions and ad-hoc sub-processes;
script, send, receive, manual and plain tasks; pools and lanes. The standard palette can still draw them
and the engine may run them, so **Check** warns: "not supported by the platform yet; the panel cannot
configure it and Check does not look at it". Each becomes supported when a use case needs it.

### 3.17 Tutorial videos, regenerated on demand

Seven narrated screen recordings are produced from the running platform, not by hand, so they are always
of the current screens:

| Video | What it shows |
|---|---|
| `01-tour` | the tabs and the idea behind each (2 min) |
| `02-forms` | designing a form: controls, rows, a rule, a data source, Test mode, publishing (2½ min) |
| `03-process` | building a process: template, panel, rules task, queues, condition, Data panel, connector, timer, Check, deploy (2 min) |
| `04-rules` | a rules table: inputs, outputs, first match wins, tests (1½ min) |
| `05-run-case` | the credit assessment generator from the start form to the booking (2 min) |
| `06-dashboard-check` | the case monitor, messages, supervisor actions, and what Check catches (2 min) |
| `07-libraries-and-app` | the Credit desk application: the platform's forms and dashboards in an app of its own, an app component, an event the app handles (2 min; needs `.\scripts\dev.ps1 start app`) |

```bash
.\scripts\dev.ps1 start                      # engine, UI and the agents; Models > Demo content > Load the demo models once
pip install edge-tts                         # the voice (free, needs internet); without it the Windows voice is used
cd platform-ui && npm run tutorial -- 02-forms   # one video
cd platform-ui && npm run tutorials              # all seven, then docs/videos/index.html
```

Each tutorial is a script in `platform-ui/scripts/tutorials/` made of steps `{ say, run }`: the sentence is
spoken and shown as a caption while `run` drives the page with a visible cursor. The recorder
(`lib/recorder.mjs`) records the browser at 1080p, places the narration on the timeline and assembles the
mp4 with ffmpeg; each script tidies up what it created. Videos land in `docs/videos/` (not in git, a few MB
each); the `.json` next to each holds the narration, so the text can be reviewed without watching. To change
a video, edit its steps and run the command again; when a screen changes, the step that no longer finds its
element fails loudly, which is how stale videos are noticed.

### 3.18 Projects: one engine, many teams

As more processes arrive the lists get long and models of different teams sit side by side. A **project**
groups a team's processes, rules tables, forms and dashboard settings, and keeps its cases apart: the
**Demo project** holds the four use cases; a new project starts empty.

- **Switch** with the project box at the top left. The page stays the same (Process stays Process), the
  lists show only the project's models, the Inbox and the Dashboard only its cases.
- **Create** with *New project…* in the same box (administrators): a name and a key such as
  `client-onboarding`. The key is in every page's URL and on every case; it cannot change later.
- **Manage** with *Manage projects…*: rename, see how many processes, tables and forms each holds, delete
  an empty one. A project with deployed models is not deleted, so nothing is orphaned.
- **Shared**: data sources and connectors are defined once and used by every project (one CRM lookup,
  one booking connector). People and queues come from the one directory.

Under the hood a project is a **Flowable tenant**: everything deployed in it and every case started from
it carry the project's key, and the engine answers queries per tenant. The same process key may exist in
two projects as two different processes, each with its own version numbers. The UI sends the project in an
`X-Project` header; an older script that sends none works in the demo project. A database from before
projects existed is moved into the demo project once, at the engine's first start, with its running cases,
tasks and history; the engine log says how much it moved.

### 3.19 Roles: who may change what

Queues decide which **tasks** a person sees (section 3.15). A **role** decides what a person may **change**
in the platform. Every user of the directory has one:

| Role | May |
|---|---|
| **Viewer** | look at everything: processes, tables, forms, dashboards, cases; work their tasks |
| **Rules editor** | the above, plus save, test and deploy rules tables |
| **Author** | the above, plus processes, forms, data sources, connectors and dashboard settings |
| **Administrator** | the above, plus create and delete projects, delete models, load the demo content |

The screens follow the role: an editor the persona may not change shows a *read-only* chip and its Deploy,
Save draft and New are off; delete icons appear only for administrators. The **engine enforces the same
rules** on every write, so a script or another tool cannot go round them: it answers 403 with who was
refused and why ("Priya Nair may not do this: the role rules lacks editing processes"). Versions record
their author.

The roles live in the directory (`role:` on each user in `application.yml`). In the demo: Dana and Marcus
are authors, Priya and Chen rules editors, Aisha and Lena administrators, the others viewers. A call
without a user (a script, an agent) counts as an administrator until login exists. When login arrives the
user comes from the token instead of the persona menu and nothing else changes; the roles then map to
directory groups like the queues do.

### 3.20 Every page has an address

Each screen has its own URL, so it can be bookmarked, sent to a colleague or opened in a second tab:

| Page | URL |
|---|---|
| Inbox, a task open | `/p/demo/inbox`, `/p/demo/inbox/<task id>` |
| Start, one process | `/p/demo/start/creditAssessment` |
| A process, a rules table, a form in their editors | `/p/demo/process/creditApproval`, `/p/demo/rules/approvalAuthority`, `/p/demo/forms/ca-review` |
| Data sources, connectors | `/p/demo/data/sources`, `/p/demo/data/connectors` |
| Dashboard of every process, of one, a case open, a view | `/p/demo/dashboard`, `/p/demo/dashboard/creditAssessment`, `…/cases/<case id>`, `?view=analytics` |
| Dashboard settings of a process | `/p/demo/dashboard/creditAssessment/settings` |
| Models, projects | `/p/demo/models`, `/p/demo/projects` |

The **project is part of the address** and nowhere else, so two tabs on two projects never mix: each tab
works in the project its URL names. The persona is kept per tab too, so one tab can be Dana starting a case
and another Omar working it. A reload brings back exactly what was open, including a draft in an editor.

### 3.21 Dashboards: templates and settings per process

The **Dashboard** tab shows every case of the project, or one process's cases when a process is picked.
**View** switches between five arrangements (templates), the same ones an application gets from the
dashboard library (section 3.22):

| View | What it shows | For |
|---|---|---|
| **My work** | my tasks (picked up by me), my queues' tasks, everyone's; the cases I am involved in | the people who work the cases |
| **Cases** | every case in a grid: subject, status, current step, who has it, due, started, plus the configured fields; filters by status and by case data; search; CSV export | finding a case, answering "where is it?" |
| **Operations** | numbers (open, waiting, overdue, completed with cycle time, tasks within SLA), the cases, the open tasks, waiting by queue and by step | the team lead's morning view |
| **Team** | tasks per person and per queue, every open task | balancing work, reassigning |
| **Analytics** | started and finished per day, cycle times, cases by status, tasks on time vs late, outcome charts | reporting, trends |

Clicking a case opens it on the right: its diagram with progress, the timeline, the form waiting for a
person (worked there, with Pick up), its data and the supervisor actions. Clicking a task opens its form.
The grids sort, filter from each column's menu, resize, and export what is shown.

**Dashboard settings** (button *Settings* when a process is picked; authors) make a process's dashboards
speak its language, without code:

- **Statuses in business words.** The engine knows "waiting on a person" or "running"; a credit team says
  *Drafting*, *In review*, *Awaiting approval*, *Declined*. A status is given either by the **step** the case
  is on (pick the steps from the process) or by a **value** in its data (`decision` equals `DECLINE`), with a
  colour. The first that matches wins; a case with no match keeps the engine's words. The statuses appear in
  the grid and in the status filter.
- **Columns**: case data fields shown after the standard columns, as text, number, amount, date or yes/no.
- **Filters**: case data fields offered as filters above the grid; a *choice* filter lists the values seen in
  the cases, a *text* filter matches what is typed.
- **Subject**: which fields name a case, tried in order.
- **Extra charts** for the Analytics view (cases by a field, such as the decision).
- **The view that opens first.**

A preview on the right follows every change. **Publish** saves a new version (kept in the registry like
forms, listed on the Models page as *Dashboard*); every dashboard of the process, in the platform and in
applications, follows it at once.

### 3.22 Using the platform's forms and dashboards in your own application

The platform's screens are built from three libraries, and any React application can use the same ones:

| Package | What it gives |
|---|---|
| `@orchestration/client` | one object that knows where the engine is, who the user is and which project: every API grouped by subject (tasks, cases, forms, models, lookups, connectors, files, directory, projects, dashboards) |
| `@orchestration/forms` | the forms designed in the platform: `<TaskForm taskId>`, `<StartForm processKey>`, `<FormView formKey>`, with every control, rule, calculation and data source; events for the application |
| `@orchestration/dashboard` | `<ProcessDashboard processKey template>`, `<WorkInbox>`, and the blocks they are made of (case and task grids, case detail, statistics, charts) |

```tsx
const client = createClient({ baseUrl: 'https://engine.example.com', project: 'demo', user: 'credit-analyst', scopeCasesToProject: true });

<ThemeProvider theme={yourDesignSystemTheme}>
  <PlatformProvider client={client} components={{ ClientSummaryCard }} onEvent={handleFormEvent}>
    <WorkInbox />                                                     {/* the user's tasks; a task opens its form */}
    <StartForm processKey="creditAssessment" onStarted={({ processInstanceId }) => navigate(`/cases/${processInstanceId}`)} />
    <ProcessDashboard processKey="creditAssessment" template="operations" />
  </PlatformProvider>
</ThemeProvider>
```

**Forms by key or by task.** `TaskForm` loads the task, its case data, its queue and the form its step
names, offers Pick up / Put back and completes the task. `StartForm` finds the start form of a process
and starts the case as the client's user. `FormView` shows any published form, editable or read-only.
When the platform publishes a new version of a form, applications show it on their next load: nothing is
redeployed.

**Events.** Every form tells the application what happens, in one shape
(`{ type, formKey, taskId, processInstanceId, values, name, payload }`): `change`, `submit`, `completed`,
`started`, `error`, and two meant for the application:

- **`action`**: an **action button** of kind **Tell the application** (Forms designer → Action button →
  *What it does*). The form does nothing itself; the application receives the event's name and the form's
  values and acts: opens its client page, prints, starts something else.
- **`component`**: raised by an app component (below).

**App components.** The form designer has an **App component** control: a place in the form for a component
of the application (a chart, a document viewer, a client header), named in the designer. The application
registers components under those names with `PlatformProvider components={…}`; each receives the field's
value (and can set it, when *Holds a value* is on), the form's values and the case data, its settings from
the designer, and `emit` to raise a `component` event. A name the application does not provide shows a
placeholder that says so, so the form stays usable in the platform. The platform itself registers two
examples, `ClientSummaryCard` and `ExposureChart`.

**Theming.** The libraries use MUI and never create a theme: they follow the application's `ThemeProvider`.
A design system that wraps MUI re-skins them with its own theme. The grids take their colours from it.

**Backend vs browser.** The libraries call the engine from the browser, with the user and project as
headers. During development an application proxies the engine through its dev server; in production
either a reverse proxy serves both, or the engine lists the application's origin under
`platform.cors.allowed-origins`. Connectors and data sources still run in the engine (section 3.14):
the browser never calls other systems directly.

Each package has a README with the full API (`packages/*/README.md`).

### 3.23 Creating an end-user application

An end-user application is what a business team uses day to day: their tasks, their requests, their
processes' dashboards, in their own look, without the designers. The generator makes one:

```bash
node packages/create-app/bin/create.mjs apps/credit-desk --name "Credit desk" --port 5176
# outside this repository: npx create-orchestration-app credit-desk
```

It creates a React + MUI application with a navigation rail: **My work** (the user's tasks, a task opens
on its own page), **Start a request** (one tab per process with a start form), and **one page per process**
showing its dashboard template, with case and task pages that have their own addresses. One file says what
the application is:

```ts
export default defineApp({
  title: 'Credit desk',
  engineUrl: '/engine',
  project: 'demo',
  user: () => sessionStorage.getItem('app.user') ?? 'credit-analyst',
  processes: [
    { key: 'creditAssessment', label: 'Credit assessments', template: 'operations' },
    { key: 'creditApproval', label: 'Credit approvals', template: 'cases' }
  ],
  components: { ClientSummaryCard },
  onFormEvent: (event, { navigate }) => { if (event.type === 'action' && event.name === 'openClient') navigate(`/clients/…`); }
});
```

Adding a process to the application is one line; its dashboard follows the settings published in the
platform. `src/theme.ts` is the one file to replace with the bank's design system.

`apps/example-app` (**Credit desk**, http://localhost:5175, `.\scripts\dev.ps1 start app`) was made this way.
Switch the user at the top right and follow a case through it: Dana starts a credit assessment with the
platform's start form and lands on the case on the *Credit assessments* page; Omar opens the review from
*My work*. On the review's Overview tab the exposure chart is **the application's own component**
(`src/components/ExposureChart.tsx`), and *Open the client file* takes him to a page of the application
(`/clients/CL-…`), because `app.config.ts` routes that event there. In the platform the same form shows the
platform's chart and a notice instead. `npm run check:example-app` drives a credit approval through the app
end to end (start, dashboard, My work, task page, the application's client card in the form, the app event,
the case page).

## 4. Repository structure

```
orchestration-platform/
├── engine-service/               Spring Boot 4 + Flowable 8, platform API, connectors, mocks, tests
│   ├── src/main/java/com/orchestration/platform/engine/
│   │   ├── decisions/            FEEL→JUEL translator, decision service
│   │   ├── processes/            process deployment
│   │   ├── registry/             model registry (JdbcClient + schema.sql)
│   │   ├── models/               /api/models REST controller
│   │   ├── projects/             projects (tenants), the X-Project header, the migration of older databases
│   │   ├── security/             roles and permissions, CORS
│   │   ├── dashboards/           dashboard settings per process
│   │   ├── connectors/           REST connectors used by the models
│   │   └── mocks/                /mock/** stand-in systems
│   ├── src/main/resources/       application.yml (H2 + postgres profile), schema.sql
│   └── src/test/java/            unit tests + three end-to-end use case tests
├── packages/                     libraries, an npm workspace (section 3.22)
│   ├── client/                   @orchestration/client: the API client
│   ├── forms/                    @orchestration/forms: renderer, widgets, TaskForm, StartForm, FormView
│   ├── dashboard/                @orchestration/dashboard: grids, case detail, charts, templates, WorkInbox
│   └── create-app/               create-orchestration-app: the end-user application generator and template
├── apps/
│   └── example-app/              "Credit desk", an end-user application made with the generator (port 5175)
├── platform-ui/                  React + MUI single-page app (Vite, TypeScript), built on the packages
│   ├── src/modeler/              ProcessEditor, RulesEditor, Flowable moddle extension
│   ├── src/forms/                the form designer (the renderer is in packages/forms)
│   ├── src/tasks/                InboxPage, StartCase
│   ├── src/dashboard/            DashboardPage, DashboardSettingsPage
│   ├── src/project/              projects, roles, the project switcher
│   ├── src/models/               ModelsPage (registry)
│   ├── src/usecases/catalog.ts   what the UI knows about each use case
│   ├── src/theme/theme.ts        the only place look-and-feel is defined
│   └── scripts/render-diagrams.mjs   renders BPMN to SVG/PNG for documentation
├── agents/                       Python external workers + shared client + tests
├── usecases/
│   ├── credit-approval-routing/  bpmn/ dmn/ forms/ tests/
│   ├── client-onboarding/        bpmn/ (onboarding + KYC review) dmn/ (2 tables) forms/ (7) tests/
│   └── trade-settlement/         bpmn/ dmn/ forms/ tests/
├── docs/                         this guide, architecture, demo script, findings, rendered diagrams
└── scripts/                      start-dev.ps1 / start-dev.sh
```

---

## 5. How to run it

### Prerequisites

Java 21, Node.js 22, Python 3.10 or newer. No database, no Docker, no licence keys. The first start
downloads Maven and npm dependencies (a few minutes, once).

### Start everything

```powershell
.\scripts\start-dev.ps1       # Windows: four windows - engine, UI, two agents
# scripts\dev.ps1 start | stop | restart | status | logs [engine|ui|agents|app|all] [-Windows]: the same parts in the
# background with logs in .dev\logs, so one part can be restarted (restart engine) without hunting for windows
```

```bash
./scripts/start-dev.sh        # macOS / Linux: same, in the background, logs in ./logs
```

Then:

1. Open http://localhost:5173 (it opens the demo project: http://localhost:5173/p/demo/inbox).
2. On a fresh database, go to **Models**, open *Demo content* and press **Load the demo models into this
   project** as an administrator (Aisha or Lena in the persona menu).
3. Use **Start** to start cases and the persona menu (top right) to see each role's inbox.
4. The end-user application: `.\scripts\dev.ps1 start app`, then http://localhost:5175.

The demo walkthrough in `docs/demo-script.md` gives a 20-minute script through all three use cases.

### Start the parts by hand

```bash
cd engine-service && ./mvnw spring-boot:run           # engine + platform API on :8080
cd platform-ui   && npm install && npm run dev        # UI on :5173
cd agents        && python document_review_agent.py   # optional: without it, KYC falls back to a human after 90 s
cd agents        && python settlement_repair_agent.py # optional: settlement continues without a suggestion after 60 s
```

To let a language model write the agents' summaries, set `ANTHROPIC_API_KEY` (and `pip install anthropic`)
or `OLLAMA_URL=http://localhost:11434` before starting them.

### Run the tests

```bash
cd engine-service && ./mvnw test        # translator, registry, lookups, files, HTTP connectors, cases (initiator, claim, messages), expression helpers, projects, roles, dashboards, CORS, use cases end to end
npm test                                # from the repository root: every package (client, forms, dashboard, generator template) and platform-ui
cd agents         && python -m unittest # agent logic
cd platform-ui    && npm run check:editor            # drives the process editor in a headless browser (engine and UI running)
cd platform-ui    && npm run check:cases             # drives the case monitor: start, open, act, complete (engine and UI running)
cd platform-ui    && npm run check:authoring         # new process from a template, draft, reload, deploy, start; new table; import, export, upload
cd platform-ui    && npm run check:forms             # build a form with a conditional field, every control (upload, link, action button), data sources, preview, draft, publish, inbox, pick up
cd platform-ui    && npm run check:pickers           # model lists: newest first, searchable, deletable; unsaved-changes guard
cd platform-ui    && npm run check:rules-inputs      # Check flags a rules task whose table reads data nothing provides (needs the credit limit request deployed)
cd platform-ui    && npm run check:connectors        # define an HTTP connector from a reply, use it on a step, run a case through it
cd platform-ui    && npm run check:assessment        # the credit assessment generator from the start form to the booking (agents running)
cd platform-ui    && npm run check:projects          # a new project, its own models and cases, two tabs that never mix, page addresses, grouped Models page
cd platform-ui    && npm run check:roles             # what a viewer, a rules editor and an administrator may change, in the screens and in the engine
cd platform-ui    && npm run check:dashboard         # dashboard settings (statuses, columns, filters), the five views, a task worked from the dashboard
cd platform-ui    && npm run check:example-app       # the end-user application end to end (needs scripts\dev.ps1 start app)
cd platform-ui    && npm run clean:tests -- --yes    # remove what earlier check runs left in the registry
cd platform-ui    && npm run validate -- ../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml   # validate any BPMN file
```

### Useful addresses

| What | Where |
|---|---|
| UI | http://localhost:5173 |
| Example end-user application | http://localhost:5175 |
| Platform API | http://localhost:8080/api/models |
| Engine REST | http://localhost:8080/process-api/… , /dmn-api/… , /external-job-api/… |
| Health | http://localhost:8080/actuator/health |
| Mock systems | http://localhost:8080/mock/… |

### Switching to PostgreSQL

```bash
DB_HOST=… DB_NAME=orchestration DB_USER=… DB_PASSWORD=… \
./mvnw spring-boot:run -Dspring-boot.run.profiles=postgres
```

Flowable creates its tables on first start; `schema.sql` creates the platform table.

---

## 6. Use case 1: Credit approval routing

**The business problem.** A credit request for a corporate borrower must be approved by the right
level: a director for small, well-rated exposures; a managing director for mid-size; the credit
committee for anything large or weakly rated. Today the thresholds live in a policy document and in
people's heads. When policy changes, the routing in the request system lags behind.

**The process.**

![Credit approval routing](img/credit-approval.svg)

Three steps: the request arrives (start form), the engine evaluates the *Approval Authority* table, and
a task is created for the group the table named. The diagram never changes when thresholds do.

**The rules table** (see section 2.2 for how to read it):

| # | Exposure amount | Internal rating | → Approver level | → Committee required |
|---|---|---|---|---|
| 1 | `>= 50000000` | `-` | CREDIT_COMMITTEE | true |
| 2 | `-` | `"BB","B","CCC"` | CREDIT_COMMITTEE | true |
| 3 | `[10000000..50000000)` | `"AAA","AA","A","BBB"` | MANAGING_DIRECTOR | false |
| 4 | `< 10000000` | `"AAA","AA","A","BBB"` | DIRECTOR | false |

The task's candidate group is literally the table's output: `flowable:candidateGroups="${approverLevel}"`.

**Saved test cases** (run from the Rules tab):

| Case | Amount | Rating | Expected |
|---|---|---|---|
| Large exposure always goes to committee | 75,000,000 | AA | CREDIT_COMMITTEE |
| Weak rating goes to committee regardless of size | 5,000,000 | B | CREDIT_COMMITTEE |
| Mid-size, investment grade | 20,000,000 | A | MANAGING_DIRECTOR |
| Just under the committee threshold | 49,999,999 | BBB | MANAGING_DIRECTOR |
| Small, investment grade | 2,000,000 | BBB | DIRECTOR |
| Exactly at the managing director threshold | 10,000,000 | AAA | MANAGING_DIRECTOR |

**What it demonstrates.** The core promise: an analyst changes a threshold, runs the tests, sees which
expectation breaks, deploys, and the next request follows the new policy. Two versions of the table sit
side by side in the registry. No developer was involved.

**Forms.** *New credit request* (borrower, amount, rating, facility type) and *Credit request approval*
(shows the request and the approver level, asks for approve/decline and conditions).

---

## 7. Use case 2: Corporate client onboarding with KYC

**The business problem.** Onboarding a corporate client means collecting documents, screening the
entity and its owners against sanctions and PEP lists, checking adverse media, rating the risk, getting
the right level of approval, then setting the client up in the CRM and giving it trading limits. It
spans the relationship manager, the KYC team, compliance, operations and several systems, and it is
where AI can help most: reading document sets.

**Two processes.** The *KYC review* is a process of its own so it can be reused (periodic reviews,
product extensions). *Client onboarding* calls it.

![Client onboarding](img/client-onboarding.svg)

![KYC review](img/kyc-review.svg)

**Step by step (KYC review).**

1. Four checks run **in parallel**: sanctions screening, PEP check and adverse media search are
   connectors to (mock) screening systems; *AI document review* is an external-worker step picked up
   by the Python agent. If the agent does not answer within 90 seconds, the timer fires, the step is
   abandoned and the case is flagged for manual document review.
2. Two rules tables run: **Country Risk** turns the country of incorporation into a band, then
   **KYC Risk Rating** combines everything into a risk rating, a review level and an EDD flag.
3. **Review level** decides the path:
   - **AUTO**: approved automatically, no human task.
   - **ANALYST**: a KYC analyst reviews (high priority if the rating is HIGH), with a due date. If the
     review is overdue, a non-interrupting timer creates *Chase overdue KYC review* for a senior.
   - **SENIOR**: the analyst reviews; if they approve, a **senior must confirm** (four-eyes). The
     senior can overrule and reject.
   - The analyst can also **request more information**, which creates a task for the relationship
     manager and loops back.
4. The result (`kycDecision`, rating, evidence) is returned to the onboarding process, which either
   creates the client in the CRM and sets trading limits through connectors and asks the RM to welcome
   the client, or asks the RM to inform the client of the decline.

**Rules table: Country Risk** (illustrative bands for the demo, not a compliance list):

| # | Country of incorporation | → Country risk band |
|---|---|---|
| 1 | `"IR","KP","SY","CU","MM"` | HIGH |
| 2 | `"KY","VG","PA","BS","TR","NG","PK","VE","LB"` | MEDIUM |
| 3 | `-` | LOW |

**Rules table: KYC Risk Rating** (hit policy First):

| # | Sanctions hit | PEP hit | Country band | Adverse media (0-100) | Entity type | Doc confidence (0-1) | Expected volume | → Rating | → Review level | → EDD |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `true` | - | - | - | - | - | - | HIGH | SENIOR | true |
| 2 | - | `true` | - | - | - | - | - | HIGH | SENIOR | true |
| 3 | - | - | `"HIGH"` | - | - | - | - | HIGH | SENIOR | true |
| 4 | - | - | - | `>= 70` | - | - | - | HIGH | SENIOR | true |
| 5 | - | - | - | - | `"SPV","TRUST"` | - | - | MEDIUM | ANALYST | true |
| 6 | - | - | `"MEDIUM"` | - | - | - | - | MEDIUM | ANALYST | false |
| 7 | - | - | - | `[30..70)` | - | - | - | MEDIUM | ANALYST | false |
| 8 | - | - | - | - | - | `< 0.8` | - | MEDIUM | ANALYST | false |
| 9 | - | - | - | - | - | - | `>= 500000000` | MEDIUM | ANALYST | false |
| 10 | - | - | - | - | - | - | - | LOW | AUTO | false |

Row 8 is where AI and rules meet: if the document review is not confident, a human looks, whatever
else is true. Ten saved test cases cover every row.

**The AI document review.** The agent receives the entity type and the list of documents supplied. A
deterministic check knows which documents each entity type needs (an SPV needs six, a corporate five)
and computes a confidence ceiling. If a language model is configured, it writes the summary an analyst
sees and can add concerns that *lower* the confidence. It cannot raise it. The analyst's screen shows
the summary, the missing documents and the confidence next to the screening results.

**Demo scenarios** (the mock systems react to keywords so a demo can steer them):

| Enter | What happens |
|---|---|
| "Maple Leaf Logistics Ltd", Canada, Corporate, all documents | everything clear → **auto-approved** in seconds; RM gets a task with the new CRM client id and approved limit |
| "Embargo Trading LLC" | sanctions hit → HIGH → analyst review (priority 80) → senior four-eyes; the senior can reject |
| owner "Minister Ana Petrova" | PEP hit → HIGH → same path |
| "Fraud Holdings" | adverse media 85 → HIGH |
| any name, entity type SPV, two documents unticked | AI reports what is missing, confidence 0.63 → MEDIUM, analyst, EDD |
| Cayman Islands (KY) | MEDIUM country band → analyst |
| leave any analyst task two minutes | *Chase overdue KYC review* appears for the senior (SLA escalation) |

**Forms.** Seven: onboarding request (start), KYC analyst review, senior approval, more information,
chase overdue, client onboarded, onboarding declined. Each review form shows the case evidence read-only
above the decision fields.

**What it demonstrates.** Systems, AI and people as steps of one governed flow; rules deciding the
level of human involvement; four-eyes; SLA escalation; a reusable sub-process; and that AI informs but
never approves.

---

## 8. Use case 3: Trade settlement exception handling

**The business problem.** Thousands of trades a day must be matched against counterparty
confirmations and settled by a cutoff. Most match and need no attention. The ones that do not
("breaks") must reach the right operations desk with the right urgency, be repaired, and be escalated
before the cutoff is missed. Straight-through rate and break ageing are the key operational metrics.

**The process.**

![Trade settlement exceptions](img/settlement-exception.svg)

1. A trade arrives (from the feed; in the demo, a start form or *Replay trade feed*).
2. **Match trade**: a connector asks the (mock) matching system. Matched → *Settled straight through*,
   end, no task.
3. Otherwise the **Settlement Break Routing** table decides the desk, the priority and whether an
   automatic repair should be tried.
4. **Auto-repair** (missing settlement instructions only): a connector enriches the SSI from reference
   data and the trade is re-matched. If it now matches → *Repaired and settled*, still no human.
5. Otherwise the **AI settlement repair agent** proposes what to do (60-second timer, then continue
   without a suggestion).
6. **Resolve settlement break**: a task for the desk the table chose, at the priority it chose, with a
   due date. If it is still open at the cutoff timer, *Escalate: cutoff at risk* goes to the ops
   supervisor while the original task stays open.

**Rules table: Settlement Break Routing** (hit policy First):

| # | Break type | Notional | Counterparty tier | Hours to cutoff | → Ops queue | → Priority | → Auto-repair |
|---|---|---|---|---|---|---|---|
| 1 | `"MISSING_SSI"` | - | - | - | OPS_SSI | 60 | **true** |
| 2 | - | - | - | `< 2` | OPS_SETTLEMENTS | 95 | false |
| 3 | `"UNKNOWN_COUNTERPARTY"` | - | - | - | OPS_CLIENT_SERVICE | 70 | false |
| 4 | `"AMOUNT_MISMATCH"` | `>= 50000000` | - | - | OPS_SETTLEMENTS | 90 | false |
| 5 | `"AMOUNT_MISMATCH"` | - | - | - | OPS_SETTLEMENTS | 60 | false |
| 6 | `"UNMATCHED"` | - | `"TIER_1"` | - | OPS_SETTLEMENTS | 40 | false |
| 7 | `"UNMATCHED"` | - | `"TIER_2","TIER_3"` | - | OPS_SETTLEMENTS | 70 | false |
| 8 | - | - | - | - | OPS_SETTLEMENTS | 50 | false |

Notice the ordering: row 1 comes before the urgency row so that a missing-SSI break is repaired
automatically even close to cutoff (faster than a human); row 2 then makes *anything else* near cutoff
top priority regardless of type. Eight saved test cases pin this down.

**The trade feed replay** starts eight trades with a designed mix: three clean matches, one missing
SSI (auto-repaired), one unknown counterparty 1.5 hours from cutoff (priority 95), two amount mismatches
(one large), and one tier-3 unmatched. Within seconds the dashboard shows the straight-through cases as
completed and the breaks in the ops queues, each with its reason and the agent's suggestion.

**Forms.** Trade from settlement feed (start), Resolve settlement break (evidence plus resolution),
Settlement cutoff at risk (escalation action).

**What it demonstrates.** The same platform handling a high-volume, mostly automatic flow: STP where
possible, rules-driven work distribution, automatic repair, AI assistance for the human cases, cutoff
escalation, and live operational metrics.

---

## 8b. Use case 4: Credit assessment generator

Shipped ready to run and documented in its own playbook, `docs/playbooks/credit-assessment.md`: a
credit analyst sets up an assessment with the financial documents; HTTP connectors defined under Data
extract the documents and pull the sector outlook and the ratios; a sub-process repeated for each of the
six criteria hands one section to the AI agent at a time, all in parallel, with a timer fallback and a
cancellation message; the analyst reviews the drafts in a full-page form (narratives with citations,
ratings, evidence tables, a calculated weighted score), can ask the relationship manager (the case's
initiator) for more or regenerate; rules decide the band and the approver; a second person approves; the
assessment is booked and the relationship manager is told. It is the reference for the tutorial videos.

## 9. Routing logic: patterns and how to build them

Routing (who or what handles the next step, and how urgently) is where most process change happens,
so it deserves its own section. Every pattern below is a decision table plus one or two model
attributes; the diagram does not change.

### 9.1 The mechanics

Three things make routing a table instead of code:

1. A **business rule task** evaluates the table and stores its outputs as case variables.
2. The next **user task** reads those variables in its attributes:
   `candidateGroups="${opsQueue}"`, `priority="${priority}"`, `dueDate="${slaDuration}"`.
3. **Gateways** read them for path decisions: `${autoRepair}`, `${reviewLevel == 'AUTO'}`.

Because the table is evaluated when the case reaches the step, redeploying the table changes routing
for every case that reaches the step afterwards, including cases already in flight upstream.

### 9.2 Patterns already implemented

| Pattern | Where | Table inputs → outputs |
|---|---|---|
| **Approval authority by amount and rating** | Credit approval | exposure, rating → approver group, committee flag |
| **Risk-tiered level of human involvement** | KYC | screening results, entity type, AI confidence, volume → AUTO / ANALYST / SENIOR |
| **Reference-data classification feeding another rule** | KYC | country → band, then band → rating (two tables in sequence) |
| **Work-queue routing with urgency** | Settlement | break type, size, tier, time to cutoff → queue, priority, auto-repair flag |
| **Exception-based processing** | Settlement | gateway on match status: only exceptions create work |
| **Four-eyes on high risk** | KYC | gateway `${reviewLevel == 'SENIOR' && kycDecision == 'APPROVE'}` |
| **Time-based escalation** | all three | non-interrupting timers create supervisor tasks |
| **Fallback when a dependency is slow** | KYC, settlement | interrupting timer on the agent step |

### 9.3 Patterns ready to add (same mechanics)

**Trade approval routing by product, notional and client tier** - a front-office example. Which desk
head must approve a trade before booking:

| # | Product | Notional (USD) | Client tier | Tenor (years) | → Approver | → Priority |
|---|---|---|---|---|---|---|
| 1 | - | `>= 250000000` | - | - | GLOBAL_HEAD | 90 |
| 2 | `"IRS","XCCY"` | `>= 50000000` | - | `> 10` | RATES_DESK_HEAD | 80 |
| 3 | `"CDS","TRS"` | `>= 25000000` | - | - | CREDIT_DESK_HEAD | 80 |
| 4 | - | `>= 50000000` | `"TIER_3"` | - | REGIONAL_HEAD | 70 |
| 5 | - | - | - | - | DESK_TRADER | 30 |

**Limit-breach escalation ladder** - how far up a breach goes depends on size and repetition:

| # | Breach % of limit | Breaches in 30 days | Client rating | → Route to | → SLA |
|---|---|---|---|---|---|
| 1 | `> 25` | - | - | CRO_OFFICE | PT2H |
| 2 | `> 10` | `>= 2` | - | HEAD_OF_CREDIT_RISK | PT4H |
| 3 | `> 10` | - | `"BB","B","CCC"` | HEAD_OF_CREDIT_RISK | PT4H |
| 4 | `> 0` | - | - | CREDIT_OFFICER | P1D |

**Regional / follow-the-sun routing** - route to the team on duty for the booking region and time:

| # | Booking region | Hour (UTC) | → Queue |
|---|---|---|---|
| 1 | `"AMER"` | `[13..22)` | OPS_TORONTO |
| 2 | `"AMER"` | - | OPS_SINGAPORE |
| 3 | `"EMEA"` | `[7..17)` | OPS_LONDON |
| 4 | `"EMEA"` | - | OPS_TORONTO |
| 5 | `"APAC"` | - | OPS_SINGAPORE |

**Document request routing** - which team chases which missing document:

| # | Missing document | Entity type | → Queue | → Auto-request from client |
|---|---|---|---|---|
| 1 | `"TAX_FORM"` | - | TAX_OPERATIONS | true |
| 2 | `"OWNERSHIP_CHART"` | `"SPV","TRUST","FUND"` | KYC_SENIOR | false |
| 3 | `"OWNERSHIP_CHART"` | - | KYC_ANALYST | true |
| 4 | - | - | RELATIONSHIP_MANAGER | true |

**Regulatory jurisdiction routing** - which reporting or review obligations apply:

| # | Booking entity country | Counterparty country | Product | → Review team | → Reporting regime |
|---|---|---|---|---|---|
| 1 | `"CA"` | - | `"IRS","CDS","FX_FORWARD"` | DERIVATIVES_COMPLIANCE | CSA |
| 2 | `"GB"` | - | `"IRS","CDS","FX_FORWARD"` | DERIVATIVES_COMPLIANCE | UK_EMIR |
| 3 | - | `"US"` | - | US_COMPLIANCE | DODD_FRANK |
| 4 | - | - | - | - | NONE |

Other routing techniques the engine supports without a table:

- **Round-robin or least-loaded assignment** inside a group: a small connector queries open tasks per
  person and sets `assignee`. Best combined with a table that picks the *group*.
- **Skills-based routing**: candidate groups built from attributes (`${'OPS_' + currency}`), or a
  table mapping product × language × seniority to a group.
- **Segregation of duties**: a task listener that excludes the previous approver from the candidates
  (four-eyes with a guaranteed different person).
- **VIP fast lane**: a table output that sets both `priority` and a shorter `dueDate`.
- **Dynamic SLA**: the table outputs the SLA duration (`PT2H`, `P1D`) and the task's due date reads it.

### 9.4 Good habits for routing tables

- Put the **most specific rules first** and a catch-all last (hit policy *First*).
- Keep **one concern per table**: classification (country → band) separate from decision (band → rating).
  Small tables are testable and reusable.
- Give every rule a **test case**, and one per boundary (`49,999,999` versus `50,000,000`).
- Output **stable codes** (`OPS_SSI`) rather than display names; the UI translates them.
- **Version and annotate**: the *Annotations* column and the registry tell the auditor why a rule exists.

---

## 10. AI agents: how they fit

An agent is a step in a process like any other, with three properties that keep it safe:

1. **Bounded role.** The agent returns facts and opinions as variables (`docConfidence`,
   `repairSuggestion`). A rules table or a person decides. There is no path where an agent's output
   alone approves or settles anything.
2. **Deterministic ceiling.** Where a check can be computed (are the required documents present?),
   it is computed, and the model's judgement can only make the case *more* cautious.
3. **Timeout to a human.** Every agent step carries a timer. An agent that is down or slow costs
   seconds, not a stuck case.

Operationally, agents are separate processes in any language that poll the engine's external-worker
API, so they can run where the model access is (an internal LLM gateway), scale independently, and be
replaced without touching the models. Adding a third agent is one Python function and one topic name.

---

## 11. Monitoring, governance and audit

- **Dashboard** (live): open cases, tasks waiting, overdue tasks, completed cases with average cycle
  time, percentage of tasks completed within SLA, waiting tasks per queue, cases per process.
- **Engine history**: every instance, task, variable change and decision evaluation is recorded with
  timestamps and actors. This is what an auditor asks for, and it is there by default.
- **Model registry**: every deployed version, when, by whom, with the author's original file and the
  file the engine received. Two versions can be compared; a bad version can be redeployed over.
- **Test cases** travel with each rules table and run before deploy.

Planned: an approval lifecycle for models (draft → review → approve → deploy, with the approver
different from the author), login with groups from the corporate directory, and heat-map overlays on the
diagrams from history data.

---

## 12. From demo to production

| Concern | Demo | Production |
|---|---|---|
| Database | H2 file | PostgreSQL or Oracle (profile + driver) |
| Users and groups | persona menu | Keycloak or corporate SSO via OIDC; token groups → candidate groups |
| Look and feel | default theme file | the organisation's MUI design-system theme |
| External systems | mock endpoints in the engine | real endpoints via connector URLs |
| Trade intake | replay button | Kafka topic → Flowable event registry |
| AI | none / Claude / Ollama | internal LLM gateway, same environment variables |
| SLAs | minutes | real durations (`PT4H`, `P1D`) in the models |
| Model changes | deploy button | draft → review → approve, roles enforced |
| Engine | Flowable open source | same, or Flowable Enterprise for vendor support and tooling |

Portability of the models: they are standard BPMN 2.0 and DMN 1.3. Flowable-specific settings are
attributes in the `flowable:` namespace (candidate groups, form keys, due dates, connector names,
external-worker topic). Alfresco Process Services uses the same concepts under the `activiti:`
namespace, except external-worker steps, which would become service tasks calling the agent over REST.

---

## 13. Glossary (quick reference)

| Term | One line |
|---|---|
| Agent | a program that takes work from the engine, uses AI or rules, and returns an opinion |
| Assignee | the one person a task is assigned to |
| BPMN | the standard notation for executable process diagrams |
| Business rule task | a step that evaluates a DMN table |
| Candidate group | the team a task is offered to |
| Case / process instance | one execution of a process |
| CMMN | the standard for unstructured case management |
| Connector | code that calls an external system from a service task |
| Decision table | rules as rows, inputs and outputs as columns |
| Deployment / version | giving the engine a model; each time makes a new version |
| DMN | the standard notation for decisions |
| Due date / SLA | when a task should be done by |
| Escalation | a new task for someone senior when an SLA is breached |
| External worker | a step done by a separate program that polls the engine |
| FEEL | the DMN standard's expression language, what analysts type |
| Flowable | the open-source BPMN/DMN/CMMN engine used here |
| Form key | the name that links a task to its form |
| Four-eyes | a second person must confirm |
| Gateway | a branching point in a diagram |
| Hit policy | what a table does when several rows match (*First*: top match wins) |
| JSON Schema | the description of a form's fields |
| JUEL | the expression language the engine evaluates; produced by the translator |
| Model registry | the platform's record of every deployed version |
| Persona | a demo stand-in for a logged-in user |
| Service task | a step done by the engine or a connector |
| STP | straight-through processing: no human touch |
| Tenant | a partition of the engine; used for sandbox testing |
| Timer boundary event | a clock on a task that fires after a duration |
| User task | a step done by a person through a form |
| Variable | a named value on a case |
| bpmn.io | the open-source browser editors for BPMN and DMN |

---

## 14. Frequently asked questions

**Why not just use Alfresco / Activiti, which we have used before?**
Open-source Activiti has no rules engine and its original team moved to Flowable; paid Alfresco Process
Services costs money before value is shown, has basic decision tables only, and its screens are Angular
where the organisation's design system is React. Flowable is the closest relative: skills and models
carry over, and the paid upgrade path (Flowable Enterprise) keeps the same engine.

**Is anything here licensed or paid?** No. Flowable, Spring, PostgreSQL, Keycloak: Apache 2.0. React,
MUI, react-jsonschema-form: MIT. bpmn.io: free for commercial use with a visible watermark. Calling a
hosted LLM costs per use; a local model through Ollama does not.

**How is this different from Decisions.com?** Decisions is a complete, commercial, .NET low-code
platform with the same shape: flow designer, rules designer, forms, dashboards, integrations, agent
orchestration. This platform delivers the same core loop on open standards and open source, in a Java
and React stack, with the parts a bank has to control (identity, data, look-and-feel, LLM access)
pluggable rather than built in.

**Can business users really change things safely?** They change decision tables and forms, test the
tables against saved cases, and deploy. The process diagrams are also editable but in practice change
less often and, in production, would go through the review lifecycle. Every version is kept, so any
change can be inspected or reverted.

**What happens to running cases when a model changes?** Nothing. They finish on the version they
started with. Rules tables are the exception by design: a case that has not yet reached the rule uses the
newest table, which is what a policy change should do.

**What if an AI agent is wrong?** Its output can only send a case to a human or make it more
cautious; a person or a rule decides. Every agent output is stored on the case and visible on the
reviewer's screen, so it is also auditable.
