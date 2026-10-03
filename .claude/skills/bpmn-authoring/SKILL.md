---
name: bpmn-authoring
description: Create or edit BPMN processes, DMN rules tables and JSON Schema forms for this Orchestration Platform (Flowable 8). Use when asked to add a workflow, change routing, add a rules table, wire a connector or AI agent, or fix a diagram. Covers conventions, the exact XML shapes the engine and editor expect, and how to validate, test and deploy.
---

# Authoring BPMN, DMN and forms for the Orchestration Platform

The platform runs Flowable 8 (BPMN 2.0, DMN 1.3). Analysts edit models in the browser (bpmn-js, dmn-js
with a properties panel); everything you write must round-trip through that editor, deploy through the
platform API and pass the same validation the editor shows. Work from a requirement to a deployed,
tested model with the loop below.

## 1. Where things live

```
usecases/<use-case>/bpmn/<process>.bpmn20.xml    one process per file, id = process key (camelCase)
usecases/<use-case>/dmn/<table>.dmn              one decision per file, decision id = table key
usecases/<use-case>/forms/<form>.form.json       JSON Schema forms (+ layout, rules); key = formKey used in the BPMN
usecases/<use-case>/tests/<table>.tests.json     cases for a rules table
platform-ui/src/usecases/catalog.ts              registers the files with the UI (until the registry serves them)
engine-service/.../connectors/*.java             connectors (beans named in flowable:delegateExpression)
engine-service/src/main/resources/application.yml  platform.agents: the AI agent topics
agents/*.py                                      the agents (Flowable external workers)
```

Only synthetic data and public-domain knowledge in models, forms and tests. Never include real
client, counterparty or institution-internal details.

## 2. The loop

1. Read the closest existing use case (`usecases/*`) and copy its shapes; do not invent new dialects.
2. Write or edit the BPMN/DMN/forms.
3. Validate: `cd platform-ui && npm run validate -- ../usecases/<case>/bpmn/<file>` (works offline; uses
   the running engine's catalogue when it is up). Fix every `error`; read every `warn`.
4. Unit tests: `cd platform-ui && npm test` (add new BPMN files to the list in `src/modeler/validate.test.ts`).
5. Rules tables: add cases to `tests/<table>.tests.json`, then run them against a running engine:
   `POST /api/models/decisions/test` with `{ "xml": "<dmn…>", "cases": [...] }`; or press "Run tests" in the UI.
6. Deploy through the platform API, never straight to Flowable:
   `POST /api/models/processes` and `POST /api/models/decisions` with `{ "fileName", "xml", "author" }`
   (decisions before the processes that use them; called processes before their callers). To hand a
   model to an analyst for review instead of deploying it, save it as a draft: `POST /api/models/drafts`
   with `{ "fileName", "xml", "author" }` (type, key and name are read from the file); it then appears
   on the Models page and opens in the editor.
7. Run the case end to end: start via `POST /process-api/runtime/process-instances`
   `{ "processDefinitionKey", "variables": [{ "name", "type", "value" }] }`, complete tasks via
   `POST /process-api/runtime/tasks/{id}` `{ "action": "complete", "variables": [...] }`.
   For a lasting check, write an integration test like `engine-service/src/test/.../CreditApprovalRoutingIT.java`.
8. Re-render pictures for the docs: `cd platform-ui && npm run diagrams`.

## 3. BPMN shapes the engine and editor expect

Root: `xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"`, `xmlns:flowable="http://flowable.org/bpmn"`,
plus `bpmndi`, `dc`, `di` for the diagram section. `<process id="key" name="Readable name" isExecutable="true">`.

| Step | XML | Notes |
|---|---|---|
| Start with a form | `<startEvent id="start" name="…" flowable:formKey="form-key" />` | the form's JSON has `"processKey": "<process id>"` |
| Human task | `<userTask id="…" name="…" flowable:candidateGroups="GROUP" flowable:formKey="form-key" flowable:dueDate="PT2M" flowable:priority="50" />` | `candidateGroups` may be `${variable}` so a rules table decides the queue; `dueDate` is an ISO duration |
| Rules task | `<serviceTask id="…" name="…" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string><![CDATA[tableKey]]></flowable:string></flowable:field></extensionElements></serviceTask>` | outputs of the table become process variables |
| Connector | `<serviceTask id="…" name="…" flowable:delegateExpression="${beanName}" />` | bean names: `GET /api/catalog/connectors`; each lists what it reads/writes |
| AI agent | `<serviceTask id="…" name="…" flowable:type="external-worker" flowable:topic="topic" />` | topics: `GET /api/catalog/agents`; always add a timer fallback (next row) |
| Timer fallback | `<boundaryEvent id="…" attachedToRef="agentTask" cancelActivity="true"><timerEventDefinition><timeDuration>PT90S</timeDuration></timerEventDefinition></boundaryEvent>` | `cancelActivity="false"` for reminders/escalations that leave the step running |
| Set case data | `<serviceTask id="…" flowable:expression="${execution.setVariable('name', 'value')}" />` | value may be a number, `true/false`, or another variable name |
| Decision | `<exclusiveGateway id="gw" name="Question?" default="flowOtherwise" />` then on each other outgoing flow `<conditionExpression xsi:type="tFormalExpression">${riskRating == 'HIGH'}</conditionExpression>` | always set a default; conditions are JUEL: `==`, `!=`, `<`, `>=`, `&&`, `||`, strings in single quotes |
| Parallel | `<parallelGateway id="fork" />` … `<parallelGateway id="join" />` | every branch must reach the join |
| Call a process | `<callActivity id="…" calledElement="otherProcessKey" flowable:inheritVariables="true"><extensionElements><flowable:out source="riskRating" target="riskRating" /></extensionElements></callActivity>` | list every result the caller needs as `flowable:out` |
| End | `<endEvent id="end" name="…" />`; with error: `<endEvent …><errorEventDefinition errorRef="err" /></endEvent>` and `<error id="err" errorCode="CODE" />` at definitions level | connectors raise `CONNECTOR_FAILED` |

Every flow node needs a `<bpmndi:BPMNShape>` and every sequence flow a `<bpmndi:BPMNEdge>` inside
`<bpmndi:BPMNDiagram><bpmndi:BPMNPlane bpmnElement="<process id>">`. Use these sizes and a left-to-right
grid so the editor shows a tidy diagram: tasks 120×80, events 36×36, gateways 50×50, 70 px gaps, branch
rows 120 px apart. Events and gateways sit vertically centred on the row (task y + 22 / y + 15). Give
flow labels explicit `<bpmndi:BPMNLabel><dc:Bounds …/></bpmndi:BPMNLabel>` when two labels would overlap.
Edges are lists of `<di:waypoint x y />` from the source border to the target border; bend at right angles.

Minimal skeleton to copy:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"
             xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
             xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             targetNamespace="http://orchestration.platform/bpmn">
  <process id="myProcess" name="My Process" isExecutable="true">
    <startEvent id="start" name="Request received" flowable:formKey="my-request" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="decide" />
    <serviceTask id="decide" name="Decide routing" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string><![CDATA[myTable]]></flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="f2" sourceRef="decide" targetRef="review" />
    <userTask id="review" name="Review" flowable:candidateGroups="${queue}" flowable:formKey="my-review" flowable:dueDate="PT4H" />
    <sequenceFlow id="f3" sourceRef="review" targetRef="end" />
    <endEvent id="end" name="Done" />
  </process>
  <bpmndi:BPMNDiagram id="d"><bpmndi:BPMNPlane id="p" bpmnElement="myProcess">
    <bpmndi:BPMNShape id="s_start" bpmnElement="start"><dc:Bounds x="160" y="142" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="s_decide" bpmnElement="decide"><dc:Bounds x="260" y="120" width="120" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="s_review" bpmnElement="review"><dc:Bounds x="450" y="120" width="120" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="s_end" bpmnElement="end"><dc:Bounds x="640" y="142" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="e_f1" bpmnElement="f1"><di:waypoint x="196" y="160" /><di:waypoint x="260" y="160" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="e_f2" bpmnElement="f2"><di:waypoint x="380" y="160" /><di:waypoint x="450" y="160" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="e_f3" bpmnElement="f3"><di:waypoint x="570" y="160" /><di:waypoint x="640" y="160" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</definitions>
```

Rules the validator enforces (same as the editor): a start and an end; every step connected in and out;
human tasks have a form and a queue; rules tasks name a deployed table; connectors and agent topics exist;
agent tasks have a timer fallback; each path out of a decision has a condition or is the default; timers
have a duration; called processes exist.

## 4. DMN rules tables

Copy `usecases/credit-approval-routing/dmn/approval-authority.dmn`. Decision `id` is the key the BPMN
references; `hitPolicy="FIRST"` (rows checked top to bottom, first match wins) unless told otherwise;
inputs are variable names with `typeRef` (`string`, `number`, `boolean`); outputs have `name` and `typeRef`.
Cells may use standard FEEL unary tests: `"BB","B"`, `[1000000..5000000)`, `< 0.8`, `not("HIGH")`, `-` for
any. The platform translates them for the engine at deploy time and rejects cells it cannot read with the
rule and column. Put the general row last as the catch-all. Add a `tests/<key>.tests.json` with
`[{ "name", "inputs": {...}, "expected": {...} }]` covering every row and the catch-all.

## 5. Forms

`usecases/<case>/forms/<key>.form.json`:

```json
{ "key": "my-review", "title": "Review", "context": ["legalName", "riskRating"],
  "schema": { "type": "object", "required": ["decision"], "properties": {
    "decision": { "type": "string", "title": "Decision", "oneOf": [
      { "const": "APPROVE", "title": "Approve" }, { "const": "REJECT", "title": "Reject" } ] },
    "comments": { "type": "string", "title": "Comments" } } },
  "uiSchema": {
    "decision": { "ui:widget": "decisionButtons", "ui:options": { "colours": { "APPROVE": "success", "REJECT": "error" } } },
    "comments": { "ui:widget": "textarea", "ui:options": { "rows": 3 }, "ui:rules": { "required": "decision = \"REJECT\"" } },
    "ui:layout": { "version": 2, "blocks": [
      { "row": [{ "caseDetails": ["legalName", "riskRating"], "span": 12 }] },
      { "row": [{ "field": "comments", "span": 8 }, { "display": "riskRating", "label": "Risk rating", "span": 4 }] },
      { "row": [{ "field": "decision", "span": 12 }] } ] } } }
```

Field names become process variables (numbers as integer/double, booleans, arrays and objects as JSON);
a field named like an existing variable is pre-filled with it. Start forms add `"processKey"`. `context`
lists variables shown read-only above the form (prefer `caseDetails` / `display` cells in the layout).

**Layout** (`"ui:layout"`, version 2): `blocks` are rows, sections and tabs. A row holds cells with a
`span` out of 12: `{ "field": "<name>", "span": 6 }` or a display cell: `{ "text": "Markdown with {{var}}" }`,
`{ "callout": "…", "title": "…", "severity": "info|success|warning|error", "rules": {…} }`,
`{ "display": "<variable>", "label": "…", "format": "text|amount|percent|date|dateTime|yesNo|json" }`,
`{ "caseDetails": ["a", "b"], "title": "…" }`, `{ "divider": true }`, `{ "spacer": true }`. A section is
`{ "section": "Title", "description": "…", "collapsible": true, "rules": {…}, "blocks": [...] }`; tabs are
`{ "tabs": [{ "label": "…", "rules": {…}, "blocks": [...] }] }`. `"ui:openAs": "page"` opens the form full
width in the inbox. Fields the layout does not place come after it, one per row.

**Rules** (`"ui:rules"` on a field, `rules` on a block): `{ "visible": "...", "required": "...", "readOnly":
"...", "disabled": "..." }`, each a FEEL expression over the case variables and the typed values
(`riskRating = "HIGH" and not(sanctionsHit)`, `country in ["IR", "KP"]`, `count(owners) > 3`,
`amount != null`). True applies the rule; a missing variable applies nothing. Hidden fields are neither
validated nor submitted. Do not use `allOf/if/then` for conditions any more (still read, no longer written).

**Controls** (schema type → `ui:widget` / `ui:field`, with `ui:options`):

| Control | Schema | uiSchema |
|---|---|---|
| Amount | `number` | `"ui:widget": "amount"`, options `currency` (ISO code or `{{currency}}`), `decimals` |
| Percentage (stored as shown: 12.5) | `number` | `"ui:widget": "percent"`, options `decimals` |
| Slider | `number` with `minimum`/`maximum` | `"ui:widget": "range"`, options `step` |
| Date / date & time / time | `string` with `format` `date` / `date-time` / `time` | `"ui:widget": "date"` / `"dateTime"` / `"time"` |
| Switch | `boolean` | `"ui:widget": "switch"` |
| Choice as radio / buttons | `string` with `enum` or `oneOf` consts | `"ui:widget": "radio"` / `"toggleButtons"` |
| Several choices | `array` of `string` with `enum`/`oneOf`, `uniqueItems` | `"ui:widget": "checkboxes"` |
| Drop-down / radio / tick boxes from a variable or a data source | `string`, or `array` of `string` | `"ui:field": "choice"`, options `source` (`variable` + `variable`, or `lookup` + `lookup`), `variant` (`dropdown`, `radio`, `checkboxes`), `params` (`{ "clientId": "counterparty.value" }` fills a URL placeholder: a dependent list) |
| Autocomplete | `string`, or `array` of `string` for several; `object` with `storeRecord` | `"ui:field": "autocomplete"`, options `source` (`options` = the schema's enum/oneOf, `variable` + `variable`, `lookup` + `lookup`), `params`, `multiple`, `freeSolo`, `storeRecord` (keep `{ value, label, ...fields }`) |
| Tree | `string` or `array` of `string` | `"ui:field": "tree"`, options `source`, `lookup`/`variable`, `multiple`, `parents` (`{ "VALUE": "PARENT" }` for typed options) |
| Decision buttons | `string` with `oneOf` consts | `"ui:widget": "decisionButtons"`, options `colours` |
| Rich text (HTML) | `string` | `"ui:widget": "richText"`, options `rows` |
| Table / data grid | `array` of `object`; item properties are the columns (`string`, `number`, `boolean`, `string` + `format: date`, `string` + `enum`/`oneOf`); `minItems`/`maxItems` | `"ui:field": "grid"` (a few rows) or `"dataGrid"` (many rows, AG Grid), options `columns` (`{ "<col>": { "type": "amount", "lookup": "<name>" } }`), `totals` (column names) |
| Repeating group | as table | `"ui:field": "repeating"`, options `itemLabel`, `columns` |
| Calculated | `number` / `string` / `boolean` | `"ui:widget": "calculated"`, `"ui:readonly": true`, options `expression` (FEEL, e.g. `sum(allocations.amount)`), `format` |

Lookups / data sources (`GET /api/lookups`): built in: `countries`, `currencies`, `entityTypes`,
`counterparties`, `instruments`, `books` and `legalEntities` (hierarchies), `documentTypes`; configured
against the mock systems: `crmClients`, `clientAccounts` (needs `{clientId}`), `issuers`, `relationshipManagers`.
Add more in the UI (Data tab, saved in `platform_lookup`) or under `platform.lookups` in `application.yml`:
`kind` static (`values`) or rest (`url` template with `{q}`, `{parent}`, `{self}`, other `{name}` parameters;
`method`, `headers` with `{env:NAME}`, `body`, `itemsPath`, `valueField`, `labelField`, `parentField`,
`cacheSeconds`). A control fills a parameter from the case or another field through `ui:options.params`.
The components behind the control names live in `platform-ui/src/forms/widgets/index.ts`.

Publish with `POST /api/forms` (body = the definition) so screens use it at once, or save a draft with
`POST /api/models/drafts`; demo files are also registered in `platform-ui/src/usecases/catalog.ts`.
Keep to the constructs above so the designer can open the form; anything else is edited as JSON there.
The round-trip test (`platform-ui/src/forms/fieldModel.test.ts`) reads every bundled form, so a new file
must open in the designer and list its schema properties in layout order. The gallery forms in
`usecases/form-gallery/forms/` show every control and layout.

## 6. Connectors and agents

New system call: add a `RestConnector` subclass in `engine-service/.../connectors/` with `label()`,
`reads()`, `writes()` and `response()`, a URL in `ConnectorProperties`, and a mock endpoint in
`MockSystemsController` so the demo runs without the real system. New agent: a Python worker in
`agents/` using `FlowableWorker(topic, handler)`, listed under `platform.agents` in `application.yml`.

## 7. Routing patterns to reuse

Rules table decides the queue (`candidateGroups="${approverLevel}"`); four-eyes (second task for a senior
group when the table says so); SLA escalation (non-interrupting timer to a supervisor task); AI with human
fallback (interrupting timer to a "set data" step then merge); straight-through vs exception (decision
right after a connector); reusable sub-process (call activity with `flowable:out` results). See
`docs/guide.md` section 9 for ready-to-add tables.
