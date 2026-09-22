---
title: Plan - Case Monitor, Properties Panel, New Processes and Forms from the UI
subtitle: What exists today, what is missing, and how we close the gaps
---

# Plan - Case Monitor, Properties Panel, New Processes and Forms from the UI

Written 2026-09-22 after reviewing four requests: a process list on the dashboard with status, forms
and actions; a way to see and edit what a task in the diagram does (for example the
"Determine approval authority" rules task); creating a new process from the UI; and a form builder.

## 1. Where we are today, honestly

| You asked for | Today | Gap |
|---|---|---|
| Dashboard: a table of running cases, filter by process and status, select a row, see status and the form, take action | Dashboard shows tiles and two charts only. The inbox shows tasks, not cases. | **Missing.** All the engine APIs it needs already exist; this is UI work only. |
| Click a task in the process editor and see its properties (type, rules table it calls, form, queue, due date) and change them | Clicking a box shows only the bpmn.io context menu: rename, change shape, delete, connect. The Flowable settings are preserved when you save (the editor extension we wrote does that) but **nothing shows them**. The only way to see that "Determine approval authority" calls the `approvalAuthority` table is to open the XML file. | **Missing, and it is the most important gap.** It was on the roadmap (phase 0 findings, README "Next") but has not been built. |
| Create a new process from the UI | The Process drop-down lists the three demo processes hard-coded in the UI. There is no "New process" button and no blank template. Deploying any BPMN already works, so the engine side is ready. | **Missing.** Was noted as "later, from the registry" in the code, not planned concretely. |
| Form builder | Forms are JSON Schema files in `usecases/*/forms/`, bundled into the UI at build time. A new form means editing a file and rebuilding. | **Missing.** Not planned in detail before. Storage must come first, the visual builder can follow. |

So: was this planned earlier? Partly. The properties panel was an explicit roadmap item. The case monitor,
creating processes from the UI, and the form builder were not, beyond a comment that models and forms would
"later come from the registry". This document is that plan.

## 2. How to read the diagram today (until the panel exists)

Every box in a BPMN diagram carries a small icon in its top-left corner that says what kind of step it is:

| Icon | Step type | Meaning in our platform |
|---|---|---|
| person | user task | a human does something through a form |
| gear | service task | the engine does something: calls a rules table, a connector, or an AI agent |
| envelope | send / receive task | a message goes out or comes in |
| arrow-into-box | call activity | another process (for example KYC Review) runs as a sub-process |

Flowable expresses "call a rules table" as a *service task of type dmn*, so in the demo the rules task
shows a gear, the same as a connector call. That is exactly why the panel matters: the icon alone does not
tell an analyst which table is called, and today nothing else does either. Step 2 below fixes this in two
ways: the panel shows the settings, and a small badge on the box says "Rules", "Connector" or "AI agent".

## 3. The plan, in four steps

The order matters because each step feeds the next: you monitor cases, then you can edit what a step does,
then you can create whole new processes, then you can create the forms those processes need.

### Step 1: Case Monitor (the dashboard table)

**Status: delivered on 2026-09-22** (guide section 3.7), including move-to-step.

**What you will see.** A new **Cases** page (or a section under Dashboard) with:

- Filters across the top: process (all deployed processes), status (running, waiting on a person, waiting on
  a system or agent, completed, cancelled, suspended), date range, free-text search on the business key
  and the main subject (client name, trade id, request id).
- A table, one row per case: subject, process, started, current step, waiting on which queue, assignee,
  due date, status. Overdue rows are marked.
- Click a row and a side panel opens with four tabs:
  1. **Overview**: the diagram with the current step highlighted, plus a timeline of the steps already
     taken with times and who did them.
  2. **Form**: the open task's form (the same form the inbox shows), pre-filled with the case data. You can
     complete it right there when your persona belongs to the task's queue.
  3. **Data**: every variable of the case in a readable table (sanctions hit, risk rating, approver level,
     repair suggestion and so on).
  4. **Actions**: reassign the task, change its due date, suspend or resume the case, cancel the case with a
     reason, and later "move to step" for correcting a case that went the wrong way.

```
Cases                                         [Process: All v] [Status: Running v] [search...]
+----------------------+-------------------+---------------------+---------------+-----------+
| Subject              | Process           | Current step        | Waiting on    | Status    |
+----------------------+-------------------+---------------------+---------------+-----------+
| Zenith Trading SPV   | Client Onboarding | Senior review       | Senior KYC    | Running   |
| TRD-100234           | Settlement Exc.   | Work settlement brk | Ops SSI       | Overdue ! |
| Meridian Bank plc    | Client Onboarding | -                   | -             | Completed |
+----------------------+-------------------+---------------------+---------------+-----------+
                                    | Overview | Form | Data | Actions |
                                    | [diagram, current step lit]        |
                                    | 10:02 Started (Priya, RM)          |
                                    | 10:02 Sanctions screening: hit     |
                                    | 10:03 AI document review 0.91      |
                                    | 10:03 KYC risk rating: HIGH/SENIOR |
                                    | 10:03 Senior review  (waiting)     |
```

**How it works underneath.** Flowable already exposes everything: the process-instance query with
variables included (one call for the whole table), the task list per case, the history of activities for
the timeline, executions for the current step, and the task/instance update endpoints for the actions.
The diagram comes from the model registry and is drawn with the bpmn-js viewer with a highlight marker on
the current step. No engine changes; a small optional platform endpoint can pre-join the data if the
table gets slow with thousands of cases.

**Effort.** About 1 to 2 days. First deliverable of the plan because it is fast and demo-visible.

### Step 2: Properties panel and smart palette (the important one)

**Status: delivered on 2026-09-22** (guide section 3.6). Also delivered with it: a connector and agent
catalogue API, a command-line validator, and a skill so AI assistants author models the same way.

**What you will see.** In the Process editor, click any box, arrow or event and a panel opens on the right
showing its settings in business language. Nothing is typed in XML. The panel changes with what you click:

| When you click | You can see and set | Stored in the diagram as (developers only) |
|---|---|---|
| the empty canvas (the process itself) | name, key, description, who may start it | process attributes, candidate starter groups |
| a start event | the start form (drop-down of forms), who may start | `flowable:formKey` |
| a user task | name, instructions, the form (drop-down), the queue it goes to (drop-down of groups, or "decided by variable" such as approver level), due in (minutes/hours/days picker), priority | `flowable:formKey`, `candidateGroups`, `dueDate` |
| a rules task | the rules table it calls (drop-down of deployed tables), and, read-only, the inputs the table expects and the outputs it writes, so you can see that "Determine approval authority" sets `approverLevel` | `flowable:type="dmn"` + the `decisionTableReferenceKey` field |
| a connector task | the connector (drop-down of registered connectors: sanctions screening, PEP check, CRM, trading limits, trade matching, SSI lookup) with the variables it reads and writes shown | `flowable:delegateExpression` |
| an AI agent task | the agent topic (drop-down of known agents) and a note that a timer fallback is recommended | `flowable:type="external-worker"` + `topic` |
| a call activity | the process to call (drop-down), pass all variables yes/no, which results come back | `calledElement`, `inheritVariables`, `flowable:out` |
| an arrow leaving a gateway | the condition, built as *variable - operator - value* (for example `riskRating equals HIGH`), or "otherwise" to make it the default path; an advanced box for a full expression | `conditionExpression`, `default` |
| a timer | the duration as minutes/hours/days, and whether it interrupts the step or runs alongside it | `timeDuration` in ISO form, `cancelActivity` |
| an end event | plain end, or an error with a code | `errorEventDefinition` |
| anything else | name and documentation | standard BPMN |

A **Problems** list under the diagram runs before Deploy and refuses to deploy while, for example, a rules
task points at a table that is not deployed, a user task has no form or no queue, an exclusive gateway has
an outgoing arrow with no condition and no default, or a call activity calls a process that does not exist.
Clicking a problem selects the offending element.

The **palette** (the toolbar on the left of the editor) gets platform entries next to the standard ones:
*Human task*, *Rules task*, *Connector*, *AI agent task*, *Call process*. Dropping one on the canvas creates
the box with the right Flowable settings pre-filled, so an analyst never has to know that a rules task is
"a service task of type dmn". Boxes also get a small coloured badge in the corner (Rules, Connector, AI)
so the diagram reads correctly at a glance. An **Advanced** toggle shows the raw properties for developers.

```
+-----------------------------------------------------------+---------------------------+
| [palette]  ( start )--> [Determine approval] --> [Review] | Rules task                |
|  o human                 authority   [Rules]      [Human] | Name  Determine approval  |
|  o rules                                                  |       authority           |
|  o connector                                              | Rules table               |
|  o AI agent                                               |  [Approval Authority   v] |
|  o call process                                           | Reads:  exposure, rating  |
|                                                           | Writes: approverLevel     |
|                                                           | [Open table]  [Advanced]  |
+-----------------------------------------------------------+---------------------------+
| Problems (0)                                                       [Validate] [Deploy] |
+---------------------------------------------------------------------------------------+
```

**How it works underneath.** bpmn-js raises an event whenever the selection changes; the panel is a React
MUI component that reads the selected element and writes changes back through the bpmn-js modelling
service, so undo/redo and the XML stay consistent. The Flowable attributes are already known to the editor
through the extension file we wrote; the panel is the layer on top of it. The drop-downs are fed by the
platform API: deployed tables and processes from the model registry, connectors from a new endpoint that
lists the registered connector beans and the variables they read and write, agents from a small
registration list, groups from the persona/group list (Keycloak later). The badges are a custom bpmn-js
renderer. This stays inside our MUI design system; we do not use the bpmn.io properties-panel package,
which is styled for Camunda and would need rewriting anyway.

**Effort.** About 4 to 5 days: panel and per-type editors (2), condition and duration builders (1),
palette and badges (1), validation and connector catalogue endpoint (1).

### Step 3: Create new processes and rules tables from the UI

**Status: delivered on 2026-09-22** (guide section 3.8), including import/export of files, uploads on
the Models page and a Start tab that follows the deployed processes.

**What you will see.**

- A **New process** button in the editor. You give a name (the key is derived), pick a use case folder and a
  starting template: blank (start, one human task, end), "rules then route" (start, rules task, gateway, two
  human tasks, end), or "copy of an existing process". The editor opens with the template and you build with
  the palette and the panel.
- **Save draft** next to Deploy. Drafts live in the model registry with status DRAFT, are listed in the
  Process drop-down, and can be reopened, renamed or deleted. Deploy promotes a draft to a live version.
- The same for rules tables: **New rules table** creates an empty table with one input and one output; the
  test runner works on it from the first row.
- **Import** a `.bpmn` or `.dmn` file and **Export** the current one, for exchange with other tools.
- The Process and Rules drop-downs, the Start page and the inbox read from the registry, not from the
  hard-coded list. The three demo use cases become seed data the engine loads into the registry on first
  start, so nothing is lost.

**How it works underneath.** The registry already stores every model version with its source; it gains a
DRAFT status, a save-draft endpoint and a delete-draft endpoint. bpmn-js can create a blank diagram; the
templates are small BPMN files we ship. The UI's catalog file is replaced by calls to `/api/models` and
`/api/forms` (see step 4), with the use case grouping kept as a folder attribute on each model.

**Effort.** About 3 days. This also delivers the draft-review-approve lifecycle that was on the roadmap,
since drafts are the first half of it.

### Step 4: Forms (storage first, builder later)

**Status: delivered on 2026-09-22**, both parts (guide section 3.9): forms are versioned in the registry
with drafts and publishing, and the visual builder with live preview and conditional fields is in the
Forms tab. The renderer stays behind one swap point so another form library can replace the look.

**Step 4a, storage, do this early.** Forms move from files into the registry as a FORM model type with the
same JSON Schema content they have today, served by `/api/forms`. The inbox, the Start page and the case
monitor load a form by key from the API. A simple **form editor** page shows the JSON on the left and the
live rendered form on the right, so a new process can get a new form without a rebuild even before the
visual builder exists. About 1 day. Without this, a process created in step 3 cannot have its own forms.

**Step 4b, the visual form builder.** A page where an analyst assembles a form without seeing JSON:

- a field palette: text, long text, number, money, percentage, date, yes/no, drop-down with options,
  multi-select, file reference, section heading, and read-only "case data" fields;
- drag to order, click a field to set its label, required, help text, validation (min/max, pattern), options;
- simple visibility rules ("show *reason* when *decision* is REJECT");
- a live preview rendered with the same components the inbox uses;
- save produces the JSON Schema and UI schema behind the scenes and stores them in the registry, versioned.

**How it works underneath.** Our forms are JSON Schema rendered by react-jsonschema-form with MUI, so the
builder is an editor for that schema: field list in, schema out. Building it ourselves keeps the look inside
the design system. The quick alternative, the bpmn.io form-js editor, is MIT licensed and works in days, but
it renders with its own styling and its own form format, so we would run two form systems. Recommendation:
build our own, after steps 1 to 3.

**Effort.** Storage and JSON editor about 1 day; visual builder about 6 to 8 days.

## 4. Recommended order and why

1. **Case Monitor** (step 1): fast, immediately visible, and it is what managers ask to see first.
2. **Properties panel, palette, validation** (step 2): the gap that stops analysts from owning a process.
3. **New process and rules table from the UI, registry drafts** (step 3): meaningful only once step 2 exists,
   otherwise a new process is an empty drawing nobody can configure.
4. **Form storage** (step 4a) straight after step 3, then the **visual builder** (step 4b) when the rest is stable.

Total, roughly three weeks of build for the four steps with the builder, about two without it. Each step
ships and is pushed on its own, with the headless-browser check extended to cover it, so you can review
after every step.

## 5. Decisions taken in this plan (tell me if you disagree)

- Actions from the Case Monitor respect the persona's queues, as the inbox does. A "supervisor" persona
  gets reassign, suspend, cancel and move-to-step. Real permissions come with Keycloak roles later.
- The properties panel is our own MUI component, not the bpmn.io properties panel.
- Rules tasks stay as Flowable service tasks of type dmn (the portable, supported form); the badge and the
  panel make them readable.
- Forms stay JSON Schema; the builder produces JSON Schema.
- The demo use cases become seed data in the registry; the files in `usecases/` remain the source of truth
  for the repository and the tests.
