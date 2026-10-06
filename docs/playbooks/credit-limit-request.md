---
title: Playbook - Credit limit request with RAF-based delegated authority
subtitle: Build a complete credit workflow in the browser, phase by phase, and run it end to end
---

# Playbook: Credit limit request

This is a step-by-step build of one real credit-group workflow using only the browser: the **Forms**,
**Rules**, **Process**, **Data** and **Models** tabs. Each phase ends with a process you can start, work
from the inbox and watch in the case monitor. Later phases add concepts; nothing from an earlier phase is
thrown away. When you have done it once, copy the structure of this file for the next use case (see
*How to reuse this playbook* at the end, and `use-case-template.md` next to it).

Conventions used below: **Tab** names are the tabs of the application; *Button* and *field labels* are
in italics; values to type are in `code`. "✔ You should see" says what success looks like; "If not"
says what to check. Technical names (process keys, form keys, variables) are fixed so the phases fit
together: keep them exactly.

A list of options shown in a table with commas between the items (for example `REVOLVER \| Revolving credit`, `TERM \| Term loan`) goes into the *Options* box **one item per line**: type the first, press **Enter**, type the next. Do not type the commas.

---

## 0. The use case card

| | |
|---|---|
| **Goal** | A relationship manager requests a new or increased credit limit for a counterparty; the platform grades the risk, checks the request against the Risk Appetite Framework (RAF), routes it to the right approval level, enriches it from systems, lets a credit analyst assess it, applies four-eyes where needed, books the limit and informs the requester. |
| **Trigger** | The relationship manager fills in the *Credit limit request* start form. |
| **Actors and queues** | Relationship manager Dana (`RELATIONSHIP_MANAGER`), credit analyst Omar (`CREDIT_ANALYST`), credit director Chen (`DIRECTOR`), credit committee (`CREDIT_COMMITTEE`). Switch persona with the drop-down at the top right. |
| **Outcomes** | Approved (limit booked), approved with conditions, declined, or sent back for more information. |
| **Systems** | CRM (clients and accounts), compliance screening (sanctions, adverse media), limits system. All are mocks shipped with the engine; the data sources and connectors that call them exist already. |
| **Rules** | *Credit risk grade* (rating × sector), *Risk appetite* (RAF caps per sector and grade), *Credit authority* (amount × grade → approval level). |
| **SLAs** | Analyst assessment due in 2 days (demo: 3 minutes), escalation to the director when overdue. |
| **Process key** | `creditLimitRequest` |

### Variable dictionary (what the case carries)

Keep this table up to date as you build; the **Variables** panel in the form designer shows the same
information computed from the models, so you can check your work against it.

| Variable | Type | Set by | Read by | Phase |
|---|---|---|---|---|
| `counterparty` | record (value, label, segment, relationshipManager, country, sector, internalRating, currentExposure) | start form (CRM data source, whole record) | forms, rules | 1 |
| `facilityType` | text: REVOLVER, TERM, GUARANTEE, TRADE_FINANCE | start form | forms | 1 |
| `requestedAmount` | number | start form | rules, forms | 1 |
| `currency` | text | start form | forms | 1 |
| `tenorMonths` | number | start form | forms | 1 |
| `purpose` | text | start form | forms | 1 |
| `internalRating` | text: AAA … CCC | start form (Phase 1: chosen; Phase 3: from the CRM record) | rules | 1 |
| `sector` | text | start form (Phase 2: chosen; Phase 3: from the CRM record) | rules | 2 |
| `creditDecision` | text: APPROVE, APPROVE_WITH_CONDITIONS, REQUEST_INFO, DECLINE | approval task | process | 1 |
| `decisionComments` | text | approval task | forms | 1 |
| `riskGrade` | text: LOW, MEDIUM, HIGH, VERY_HIGH | rules table *Credit risk grade* | rules, forms, routing | 2 |
| `withinAppetite`, `appetiteLimit` | yes/no, number | rules table *Risk appetite* | routing, forms | 2 |
| `approverLevel` | text: CREDIT_ANALYST, DIRECTOR, CREDIT_COMMITTEE | rules table *Credit authority* | task queue | 2 |
| `legalName`, `countryOfIncorporation`, `principalOwner` | text | start form (calculated from the record) | connectors | 3 |
| `sanctionsHit`, `sanctionsMatches`, `adverseMediaScore`, `adverseMediaHeadlines` | yes/no, list, number, list | connectors | forms, rules | 3 |
| `currentExposure`, `totalExposure` | number | start form (calculated from the record) | rules, forms | 3 |
| `clientId` | text | start form (calculated) | limits connector | 3 |
| `facilities`, `covenants`, `narrative`, `conditions` | table, table, rich text, list | assessment form | senior form | 4 |
| `seniorDecision`, `seniorComments` | text | four-eyes task | process | 4 |
| `aiSummary`, `aiConfidence` | text, number | AI agent | forms | 5 |
| `expectedAnnualVolume`, `riskRating`, `limitId`, `approvedLimit` | number, text, text, number | set case data step; limits connector | end form | 5 |

### Naming conventions

- Process keys and variables: `camelCase` (`creditLimitRequest`, `requestedAmount`).
- Form keys: `kebab-case` with the process as prefix (`credit-limit-request`, `credit-limit-approval`).
- Rules table keys: `camelCase` (`creditRiskGrade`); their outputs are the variable names.
- Codes stored in the case: `UPPER_SNAKE` (`APPROVE_WITH_CONDITIONS`); labels are for people.
- Queues are the group names the personas carry (`CREDIT_ANALYST`, `DIRECTOR`, `CREDIT_COMMITTEE`).

### Before you start

1. Start everything (`scripts/start-dev.ps1`), open http://localhost:5173.
2. **Models** → *Demo content* → *Load the demo models into this project* (as an administrator) once, so the demo forms, tables and processes exist (the gallery
   forms are handy to peek at while you build).
3. **Data** → check that *CRM clients*, *Accounts of a client*, *Issuers* and *Relationship managers* are
   listed. Pick *CRM clients* → *Try it*: ten clients, each record carrying `sector`, `internalRating`
   and `currentExposure`. This is the master data the use case leans on.

---

## Phase 1 — Request → approve (the smallest running process)

**You build**: a start form, a task form with decision buttons, a process with one human task.
**Concepts**: start form vs task form, how variables flow, queues, deploy, Start tab, inbox, case monitor.

### 1.1 The start form

1. **Forms** → *New*. *Name* `Credit limit request`, *Key* `credit-limit-request` → *Create*.
2. With nothing selected, the right pane shows the form's settings: *Starts a process* — leave it for
   now (the process does not exist yet; you come back in 1.3). *Opens as*: *Side panel*.
3. Add the fields below. Click a control in the palette to add it at the end, or drag it next to another
   field to share a row (a vertical bar shows where it lands). Select a field to set its properties in
   the right pane; the *Field name* follows the label until you change it, so set the label first and
   then correct the name if needed.

| Control (palette) | Label | Field name | Settings (General / Rules / Validation) | Width |
|---|---|---|---|---|
| Autocomplete | `Counterparty` | `counterparty` | *Options come from*: **A data source** → *Data source*: **CRM clients** (not *Counterparties*: only the CRM records carry rating, sector and exposure). Turn on **Store the whole record**. Rules: *Required* = Yes | half |
| Choice | `Facility type` | `facilityType` | *Options, one per line*: `REVOLVER \| Revolving credit`, `TERM \| Term loan`, `GUARANTEE \| Guarantee`, `TRADE_FINANCE \| Trade finance`. Rules: Required = Yes | half |
| Amount | `Requested amount` | `requestedAmount` | *Currency* `{{currency}}` (shows the currency chosen below). Validation: *Minimum* `1`. Rules: Required = Yes | one third |
| Autocomplete | `Currency` | `currency` | *Options come from*: A data source → **Currencies**. *Default value* `USD`. Rules: Required = Yes | one third |
| Number | `Tenor (months)` | `tenorMonths` | Validation: Minimum `1`, Maximum `360` | one third |
| Choice | `Internal rating` | `internalRating` | Options: `AAA`, `AA`, `A`, `BBB`, `BB`, `B`, `CCC` (one per line, value = label). Rules: Required = Yes | half |
| Long text | `Purpose` | `purpose` | *Rows* 3. Help text: `What the facility is for and why now.` | full |

   Put *Requested amount*, *Currency* and *Tenor* on one row (drag the second and third onto the right
   half of the first), *Counterparty* and *Facility type* on one row, *Internal rating* and *Purpose* on
   their own rows.

4. *Design* → *Test*. Type `alpen` in *Counterparty*: the CRM is searched and *Alpenbank AG* offered.
   Fill the rest and press *Submit (test)*: the box under the form shows the case data a submission would
   produce, with `counterparty` as a record (`value`, `label`, `country`, `sector`, `internalRating`, …).
   Back to *Design*.
5. *Save draft*, then *Publish*. ✔ *Published version 1*; the status chip says so.

_(screenshot: the start form in Test mode with the counterparty picked)_

> **Why a start form?** Its fields become the case's first variables. Every later form and rule reads
> them by name; the *Variables* panel of any later form will list them as "Start form".

### 1.2 The approval form

1. **Forms** → *New*. *Name* `Credit limit approval`, *Key* `credit-limit-approval` → *Create*.
2. Add:

| Control | Label | Field name | Settings | Width |
|---|---|---|---|---|
| Case details | *(title)* `Request` | — | *Variables shown*: `requestedAmount`, `currency`, `facilityType`, `tenorMonths`, `internalRating`, `purpose` (type each and press Enter) | full |
| Read-only value | `Counterparty` | — | *Variable* `counterparty.label` | one third |
| Read-only value | `Country` | — | *Variable* `counterparty.country` | one third |
| Read-only value | `Current exposure` | — | *Variable* `counterparty.currentExposure`, *Format* Amount | one third |
| Long text | `Comments` | `decisionComments` | Rows 3. Rules: *Required* → *When a condition holds…* → `creditDecision` *is one of* `REQUEST_INFO, DECLINE` | full |
| Decision buttons | `Decision` | `creditDecision` | Options: `APPROVE \| Approve \| success`, `APPROVE_WITH_CONDITIONS \| Approve with conditions`, `REQUEST_INFO \| Request more information \| warning`, `DECLINE \| Decline \| error` | full |

3. Press **Variables** in the canvas toolbar; the panel opens under the canvas. It says *No process uses this form yet*
   and lets you browse a process; after 1.3 it will say *Approve request · Credit limit request* and
   mark every start-form variable as existing at this step. Close it.
4. *Test*: the sample values stand in for the case; press *Decline* without a comment → the comment is
   required and the form does not submit; add a comment → the values appear. *Design*, *Publish*.

### 1.3 The process

1. **Process** → *New*. *Name* `Credit limit request`, *Key* `creditLimitRequest`, template **One human
   task** → *Create*. ✔ Start → *Review the request* → end.
2. Click the **start event** (the circle). In the right pane: *Start form* → **Credit limit request**.
   (Its "Who may start it" can stay empty.)
3. Click the **human task**. *Name* → `Approve request` (double-click the box or use the panel).
   *Form* → **Credit limit approval**. *Queue (group)* → `DIRECTOR`. *Due in* → `2` days. *Priority* `50`.
4. Press *Check*. ✔ *No problems found. Ready to deploy.* (If it lists "choose the form" or "choose the
   queue", you missed a setting; click the problem to jump to the step.)
5. *Deploy*. ✔ *Deployed version 1*.
6. Go back to **Forms**, pick *Credit limit request*, set *Starts a process* → **Credit limit request**,
   *Publish* (version 2). This tells the designer and the Start tab which process the form belongs to.

_(screenshot: the process with the start event selected and the start form chosen)_

### 1.4 Run it

1. **Start** → tab *Credit limit request*. Pick *Alpenbank AG*, `REVOLVER`, `5,000,000`, `USD`, `24`,
   rating `A`, a purpose → *Submit*. ✔ "Started credit limit request (case …). Check the inbox or the dashboard."
2. Persona drop-down (top right) → **Chen · Credit director**. **Inbox** → *Approve request* is there,
   due in 2 days. Open it: the request details and counterparty are read-only, the decision buttons at
   the bottom. Press *Approve*. ✔ The task disappears; the case is complete.
3. **Dashboard** → the cases table: filter *Completed*, open the case → *Overview* shows the diagram with
   the path taken and the timeline; *Data* lists every variable, including the whole `counterparty`
   record and `creditDecision = APPROVE`.

✔ **Phase 1 exit**: a request can be started, approved from the inbox and found in the case monitor with
its data. Export what you built (optional, see *Keeping the files*): **Process** → *File* → *Export as
file*; **Forms** → *File* → *Export as file* for both forms.

**If not**
- The Start tab says "No process can be started yet": the deployed process has no start form, or the
  form is not published — redo 1.3 step 2 and 1.1 step 5.
- The task is not in Chen's inbox: the queue on the task is not `DIRECTOR`; redeploy; already-running
  cases keep their old version, start a new one.
- The decision buttons do nothing: a required field is empty (the comment rule) — the message appears
  under the field.

---

## Phase 2 — Rules decide the route

**You build**: three rules tables; the process runs them and routes by their outputs; the queue comes
from a variable.
**Concepts**: FEEL in cells, rules tasks, path conditions, `${variable}` queues, the variable catalogue.

### 2.1 Add the sector to the start form

**Forms** → *Credit limit request* → add a *Choice* `Sector` (`sector`) next to *Internal rating*, options
one per line: `FINANCIALS | Financials`, `ENERGY | Energy`, `SHIPPING | Shipping`,
`INFRASTRUCTURE | Infrastructure`, `RETAIL | Retail`, `REAL_ESTATE | Real estate`; Rules → Required = Yes.
*Publish*.

> **Shortcut.** The three tables below are also in the repository as files
> (`usecases/credit-limit-request/dmn/`, with test cases in `tests/`). To load them without typing, deploy
> the three files (**Rules** → *File* → *Import a DMN file…*, then *Deploy*); to build them yourself, follow 2.2 to 2.4.
> Either way, open each from the *Rules table* list to see the finished table.

### 2.2 Rules table: Credit risk grade

1. **Rules** → *New*. *Name* `Credit risk grade`, *Key* `creditRiskGrade` → *Create*. A table with one
   input and one output opens; the hit policy in the top-left corner is **F** (first matching row wins).
2. Click the *Input 1* header: *Input label* `Internal rating`, *Input expression* `internalRating`,
   *Type* string. Hover the header and press **+** to add a second input: label `Sector`, expression
   `sector`, string.
3. Click the *Output 1* header: *Output name* `riskGrade`, *Output label* `Risk grade`, string.
4. Add rows with **+** at the bottom (double-click a cell to edit; `-` or empty means "any"):

| Internal rating | Sector | → riskGrade |
|---|---|---|
| `"AAA","AA","A"` | `-` | `"LOW"` |
| `"BBB"` | `"SHIPPING","REAL_ESTATE"` | `"HIGH"` |
| `"BBB"` | `-` | `"MEDIUM"` |
| `"BB"` | `-` | `"HIGH"` |
| `"B","CCC"` | `-` | `"VERY_HIGH"` |

5. *Deploy*. ✔ *Deployed version 1*. (The platform translates the FEEL cells for the engine and tells
   you how many it translated.)

### 2.3 Rules table: Risk appetite (RAF)

Same steps. *Name* `Risk appetite`, *Key* `riskAppetite`. Inputs: `Sector` (`sector`, string),
`Risk grade` (`riskGrade`, string), `Requested amount` (`requestedAmount`, number). Outputs:
`withinAppetite` (boolean), `appetiteLimit` (number).

| Sector | Risk grade | Requested amount | → withinAppetite | → appetiteLimit |
|---|---|---|---|---|
| `-` | `"VERY_HIGH"` | `-` | `false` | `0` |
| `"SHIPPING","REAL_ESTATE"` | `"HIGH"` | `<= 10000000` | `true` | `10000000` |
| `"SHIPPING","REAL_ESTATE"` | `"HIGH"` | `> 10000000` | `false` | `10000000` |
| `-` | `"HIGH"` | `<= 25000000` | `true` | `25000000` |
| `-` | `"HIGH"` | `> 25000000` | `false` | `25000000` |
| `-` | `"MEDIUM"` | `<= 75000000` | `true` | `75000000` |
| `-` | `"MEDIUM"` | `> 75000000` | `false` | `75000000` |
| `-` | `"LOW"` | `<= 200000000` | `true` | `200000000` |
| `-` | `-` | `-` | `false` | `200000000` |

*Deploy*.

### 2.4 Rules table: Credit authority

*Name* `Credit authority`, *Key* `creditAuthority`. Inputs: `Requested amount` (`requestedAmount`,
number), `Risk grade` (`riskGrade`, string). Output: `approverLevel` (string). The outputs are the
queue names, so the task can use the output directly.

| Requested amount | Risk grade | → approverLevel |
|---|---|---|
| `>= 50000000` | `-` | `"CREDIT_COMMITTEE"` |
| `-` | `"VERY_HIGH"` | `"CREDIT_COMMITTEE"` |
| `[10000000..50000000)` | `-` | `"DIRECTOR"` |
| `< 10000000` | `"HIGH"` | `"DIRECTOR"` |
| `< 10000000` | `"LOW","MEDIUM"` | `"CREDIT_ANALYST"` |

*Deploy*.

> **Tests**: the demo tables carry saved test cases (*Run tests*). Tables created in the browser do not
> have a test editor yet; the test file (`usecases/<case>/tests/<table>.tests.json`, see the demo files
> for the shape) is added when you export the use case to the repository (*Keeping the files*). Until
> then, Phase 2.6 is the test.

### 2.5 The process routes by the rules

1. **Process** → *Credit limit request*. Drag the **Rules task** from the palette (hover the palette icons:
   *Rules task: run a rules table*) onto the flow between the start and *Approve request* — drop it on the
   arrow and bpmn-js splices it in. Name it `Grade the risk`. Panel: *What this step does* is already
   *Rules task*; *Rules table* → **Credit risk grade**. The panel shows *Reads* `internalRating`,
   `sector` and *Writes* `riskGrade`.
2. Add two more rules tasks after it in the same way: `Check risk appetite` → table **Risk appetite**;
   `Decide approval level` → table **Credit authority**.
3. Replace the single approval with a decision: drag a **gateway** (diamond) from the palette after
   *Decide approval level*; two paths out of it:
   - to *Approve request* (keep the task): click the arrow → in the panel build the condition as
     *Case data field* `withinAppetite`, *Operator* `is yes`. Name the arrow `Within appetite`.
   - to a new **Human task** `Committee review (appetite breach)`: *Form* → **Credit limit approval**,
     *Queue* `CREDIT_COMMITTEE`, *Due in* `5` days, *Priority* `80`. Turn on *Otherwise path* on this
     arrow and name it `Appetite breached`. Draw an arrow from the committee task to the end event.
4. Click *Approve request* → *Queue (group)*: type `${approverLevel}` (the drop-down accepts text).
   The rules table decides the queue.
5. *Check* → ✔ no problems; *Deploy* (version 2).

_(screenshot: the process with three rules tasks, the gateway and two human tasks)_

### 2.6 Run the routes

Start three cases and watch where they go (**Dashboard** → the case → *Data* shows `riskGrade`,
`withinAppetite`, `appetiteLimit`, `approverLevel`):

| Counterparty | Amount | Rating | Sector | Expect |
|---|---|---|---|---|
| Thames Asset Management | 3,000,000 | AA | FINANCIALS | grade LOW, within appetite, queue **CREDIT_ANALYST** → Omar's inbox |
| Boreal Energy Holdings | 20,000,000 | BBB | ENERGY | MEDIUM, within appetite, **DIRECTOR** → Chen |
| Delta Shipping Lines | 15,000,000 | BB | SHIPPING | HIGH, appetite cap 10,000,000 breached → *Committee review*, **CREDIT_COMMITTEE** |

Open the approval form for one of them: **Forms** → *Credit limit approval* → *Variables*: the panel now
shows `riskGrade`, `withinAppetite`, `appetiteLimit`, `approverLevel` as *Rules table* outputs that exist
at this step. Add three *Read-only value* blocks for `riskGrade`, `appetiteLimit` (Amount) and
`withinAppetite` (Yes / No) and a *Note*: text `This request breaches the risk appetite cap of
{{appetiteLimit}}.`, kind *Error*, Rules → *Visible* → when `withinAppetite` *is no*. *Publish*. Open
the committee task in the inbox: the note shows; open Omar's task: it does not.

✔ **Phase 2 exit**: the three tables decide grade, appetite and approver; the queue follows the table;
the breach goes to the committee; the approval form explains why.

**If not**
- *Deploy* refuses a table: a cell the translator cannot read — strings need quotes (`"HIGH"`), lists are
  comma-separated, ranges `[a..b)`, comparisons `>= 1000`.
- The case stops at a rules task with an error in the timeline: the table reads a variable the case does
  not have (check spelling against the variable dictionary) or the table is not deployed.
- No path matches at the gateway: every decision needs an *Otherwise path*.

---

## Phase 3 — Enrich from systems

**You build**: fields derived from the CRM record; connectors that screen the counterparty in parallel,
with a fallback when a system is down; the approval form shows the results.
**Concepts**: calculated fields, connectors, parallel gateway, error boundary, read-only displays,
dependent drop-downs.

### 3.1 Derive from the record instead of typing

**Forms** → *Credit limit request*:
1. Delete the *Internal rating* and *Sector* choices (select, Delete).
2. Add **Calculated** fields (Rich group), *Result* text unless said otherwise, placed in one row:

| Label | Field name | Expression | Format | Width |
|---|---|---|---|---|
| `Internal rating` | `internalRating` | `counterparty.internalRating` | As is | One quarter (3) |
| `Sector` | `sector` | `counterparty.sector` | As is | One quarter (3) |
| `Current exposure` | `currentExposure` | `counterparty.currentExposure` (Result *Number*) | Amount | One quarter (3) |
| `Total exposure after this request` | `totalExposure` | `currentExposure + requestedAmount` (Result Number) | Amount | One quarter (3) |

   > These only fill once a counterparty from **CRM clients** is picked. If the field says "nothing" or the
   > expression helper says `counterparty has no "internalRating"`, the Counterparty control uses the wrong
   > data source: open it and set *Data source* to **CRM clients** (not *Counterparties*, which has no
   > rating, sector or exposure) with *Store the whole record* on. In the designer the first CRM client
   > is the sample, so the helper under the expression shows a value right away.

   and, for the connectors of 3.3 and the limits booking of Phase 5, three more (they can sit in a
   collapsed *Section* called `Derived data`):

| Label | Field name | Expression | Width |
|---|---|---|---|
| `Legal name` | `legalName` | `counterparty.label` | One third (4) |
| `Country of incorporation` | `countryOfIncorporation` | `counterparty.country` | One third (4) |
| `Client id` | `clientId` | `counterparty.value` | One third (4) |

3. Add a **Note**, kind *Warning*, text `This more than doubles the exposure on {{counterparty.label}}.`,
   Rules → *Visible* → when a condition holds → FEEL `requestedAmount > currentExposure * 2`. (The RAF
   cap itself is checked by the rules table after the form is submitted; the note is an early hint.)
4. *Test*: pick a counterparty — the derived fields fill themselves; change the amount — the total
   follows. *Publish*.
5. **Rules** → *Risk appetite*: change the third input from `requestedAmount` to `totalExposure`
   (label `Total exposure`). *Deploy*. The RAF cap now applies to the whole exposure, which is what a
   framework means.

### 3.2 A dependent drop-down (settlement account)

Still in the start form, add a **Choice** `Disbursement account` (`disbursementAccount`): *Options come
from* → A data source → **Accounts of a client**. The panel says the source *needs clientId*: set
*clientId comes from* → `counterparty.value`. *Test*: the account list fills only after a counterparty
is chosen, and only with that client's accounts. *Publish*.

> **Where do options come from?** Three places: a list typed in the designer; a *case variable* holding
> the list (something a connector put in the case, per case); or a *data source* (**Data** tab: master
> data from any API or a static list, shared by all forms). A data source whose URL has a parameter is a
> dependent list. See guide section 3.10 for defining a source from your own API and trying it.

### 3.3 Screen the counterparty in parallel

**Process** → *Credit limit request*:
1. Between the start event and *Grade the risk*, add two **parallel gateways** (one to split, one to join).
   The left palette has them at the bottom: the diamond with a **+** is the **Parallel gateway** (the
   diamond with an **X** next to it is a *Decision*, one path only). Drag the **+** diamond onto the
   arrow between *Request received* and *Grade the risk*: the arrow lights up and the gateway splices
   itself in. Drag a second **+** onto the arrow between the first gateway and *Grade the risk*.
   (If you ever need to change a gateway's kind: click it, wrench icon, *Parallel Gateway*.)
   Then drag two **Connector** steps (the palette icon with the gear) into the free space above and
   below the line between the two gateways, and draw the arrows: click the first gateway, drag from the
   arrow icon in the little menu next to it to a connector; connector to the second gateway. Both
   connectors need an arrow in and an arrow out. Name and set them:
   - `Sanctions screening` → *Connector* **Sanctions screening** (the panel shows *Reads* `legalName`,
     `countryOfIncorporation`, `principalOwner`, *Writes* `sanctionsHit`, `sanctionsMatches`; the form
     now provides the first two — `principalOwner` may be empty).
   - `Adverse media search` → *Connector* **Adverse media search** (*Reads* `legalName`, *Writes*
     `adverseMediaScore`, `adverseMediaHeadlines`).
   The second gateway waits for both and then continues to *Grade the risk*.
2. A fallback for a system that is down: drag the **intermediate event** (the double circle in the palette)
   onto the border of *Adverse media search* (it snaps on as a boundary event), wrench → *Error Boundary
   Event*; the panel's *Error code* can stay empty (any error). From it, a **Set case data** step (a
   service task with *What this step does* → *Set case data*): *Set case data field* `adverseMediaScore`,
   *To value* `0`.
   **Do not draw this step into the parallel gateway.** A parallel join waits for every incoming arrow,
   and this one only fires when the search fails, so every normal case would wait for ever. Instead put
   a **Decision** (the **X** diamond) right after *Adverse media search*, name it `Adverse media done`,
   draw *Adverse media search* → it, *Set case data* → it, and it → the second parallel gateway. The
   Decision here just merges two paths (no conditions needed). The case continues when the search fails,
   with `adverseMediaScore` 0. (*Check* warns about the mistake: "this join waits for every incoming
   path, but the path from … only runs when a step fails".)
3. *Check*, *Deploy*.

### 3.4 Show the results

**Forms** → *Credit limit approval*: a **Section** `Screening` with *Read-only value* blocks
`sanctionsHit` (Yes / No), `sanctionsMatches` (Structured), `adverseMediaScore`, `adverseMediaHeadlines`
(As is: it is one line of text), a **Note** kind *Error*, visible when `sanctionsHit = true`, text `Sanctions screening
returned a hit: see the matches before deciding.` *Publish*.

Run a case for **Alpenbank AG**. Open the approval task: the screening section is filled (`sanctionsHit`
No, an adverse media score) and the case's timeline shows both connectors ran in parallel. All CRM
clients are clean; the mock returns a hit for a legal name containing "Sanction" or "Embargo" or a
country IR, KP, SY or CU, which is what the note is for.

✔ **Phase 3 exit**: the request derives rating, sector and exposure from the CRM record; the RAF cap
applies to total exposure; screening runs in parallel with a fallback; the approver sees the results.

---

## Phase 4 — Analyst assessment and four-eyes

**You build**: a credit memo form with rich controls; a request-more-information loop back to the
relationship manager; a senior four-eyes step for director-level and above; due dates with escalation.
**Concepts**: tabs and sections, tables with totals, repeating groups, rich text, rules on fields,
loops, timers.

### 4.1 The assessment form

**Forms** → *New* `Credit assessment` (`credit-limit-assessment`), *Opens as* **Full page**. Layout:
a *Case details* block (`requestedAmount`, `currency`, `facilityType`, `tenorMonths`, `riskGrade`,
`approverLevel`), then **Tabs**:

- **Request**: read-only values for `counterparty.label`, `counterparty.country`, `sector`,
  `internalRating`, `currentExposure` (Amount), `totalExposure` (Amount), `appetiteLimit` (Amount),
  `purpose`; the screening section from 3.4 (copy the same blocks).
- **Facilities**: a **Table** `Facilities` (`facilities`), columns
  `facility | Facility`, `type | Type | choice | REVOLVER=Revolving; TERM=Term loan; GUARANTEE=Guarantee`,
  `limit | Limit | amount`, `maturity | Maturity | date`, `secured | Secured | yesNo`; *Totals under the
  table* `limit`; Validation *Min rows* 1. A **Calculated** `Total limit requested` (`totalLimit`,
  `sum(facilities.limit)`, Number, Amount). A **Note** kind *Warning* visible when
  `totalLimit > 0 and totalLimit != requestedAmount` (so it stays quiet until a facility is entered): `The facilities add up to {{totalLimit}}, the request says
  {{requestedAmount}}.`
- **Covenants**: a **Table** `Covenants` (`covenants`): `covenant | Covenant`, `threshold | Threshold`,
  `frequency | Frequency | choice | QUARTERLY=Quarterly; SEMI_ANNUAL=Semi-annual; ANNUAL=Annual`,
  `tested | Tested | yesNo`. A **Yes / no** switch `Covenants currently met` (`covenantsOk`) and a
  *Long text* `Breach and remedy` (`covenantBreach`) visible and required when `covenantsOk = false`.
- **Assessment**: **Rich text** `Credit narrative` (`narrative`, Required = Yes, rows 8); a **Number**
  slider `Risk score` (`riskScore`, 0–100, step 5); a **Repeating group** `Conditions precedent`
  (`conditions`, item `Condition`): `condition | Condition`, `dueBy | Due by | date`,
  `owner | Owner | choice | RM=Relationship manager; CLIENT=Client; LEGAL=Legal`.
- **Decision**: a **Note** kind *Information*: `Fill in the conditions precedent on the Assessment tab
  before choosing "Recommend with conditions"; the buttons submit at once.`; *Long text* `Comments`
  (`decisionComments`, Rules → Required when `creditDecision` *is one of* `REQUEST_INFO, DECLINE`);
  **Decision buttons** `Decision` (`creditDecision`): `APPROVE \| Recommend approval \| success`,
  `APPROVE_WITH_CONDITIONS \| Recommend with conditions`, `REQUEST_INFO \| Request more information \|
  warning`, `DECLINE \| Recommend decline \| error`.

*Test* it, *Publish*.

### 4.2 Three more small forms

- `More information` (`credit-limit-more-info`): a *Case details* block (`requestedAmount`,
  `counterparty.label`), a *Read-only value* `decisionComments` labelled *What the analyst asked for*,
  *Long text* `Additional information` (`additionalInformation`, Required = Yes), *Decision buttons*
  `Send` (`moreInfoSent`) with one option `RESUBMIT \| Resubmit the request`. *Publish*.
- `Senior approval (four-eyes)` (`credit-limit-senior`): a *Case details* block (`requestedAmount`,
  `riskGrade`, `totalExposure`, `creditDecision`, `decisionComments`); the analyst's work shown without
  being editable — add the **same fields with the same names** and set Rules → *Read-only* = Always on
  each: *Rich text* `narrative`, *Table* `facilities` (same columns as 4.1), *Number* `riskScore`,
  *Repeating group* `conditions`; then *Long text* `Comments` (`seniorComments`) and *Decision buttons*
  `seniorDecision`: `APPROVE \| Confirm approval \| success`, `DECLINE \| Overrule and decline \| error`.
  Fields named like existing variables start with their values, which is how the senior sees the
  analyst's narrative and facilities. *Publish*.
- `Overdue assessment` (`credit-limit-overdue`): a *Case details* block (`counterparty.label`,
  `requestedAmount`, `approverLevel`), a *Note* kind *Warning* `The assessment is overdue.`, *Decision
  buttons* `Acknowledge` (`overdueAcknowledged`) with one option `NOTED \| Noted`. *Publish*.

### 4.3 The process grows

**Process** → *Credit limit request*:
1. Rename *Approve request* to `Assess the request`, *Form* → **Credit assessment**, *Due in* `3`
   minutes for the demo (`2` days in life), *Queue* stays `${approverLevel}`.
2. After it, an **exclusive gateway** `Outcome?` with three paths:
   - `creditDecision` *equals* `REQUEST_INFO` → **Human task** `Provide more information`, *Form* **More
     information**, *Queue* `RELATIONSHIP_MANAGER`; then an arrow from this task back to *Assess the
     request* (a loop).
   - `creditDecision` *equals* `DECLINE` → end event `Declined`. (Rename the existing end event *Done* to
     `Approved`, and give *Committee review (appetite breach)* its own end event `Committee decided`.)
   - *Otherwise path* → a second gateway `Four eyes needed?`:
     - `approverLevel` *equals* `CREDIT_ANALYST` → **Human task** `Senior approval`, *Form* **Senior
       approval (four-eyes)**, *Queue* `DIRECTOR`.
     - *Otherwise path* → a second **Human task** `Senior approval (MD)`, same form, *Queue*
       `MANAGING_DIRECTOR` (a director's or the committee's recommendation is confirmed one level up).
     Both senior tasks lead to a gateway `Confirmed?`: `seniorDecision` *equals* `APPROVE` → end
     `Approved`; *Otherwise path* → the `Declined` end.
3. Escalation: drag a **boundary event** onto *Assess the request*, wrench → *Timer Boundary Event*,
   *After* `3` minutes, *When the time is up* → **Keep the step and also follow this path**; from it a
   **Human task** `Chase overdue assessment`, *Form* **Overdue assessment**, *Queue* `DIRECTOR`,
   *Priority* `90`, leading to its own end event `Chased`.
4. *Check*, *Deploy* (version 4).

### 4.4 Run the loop and the four-eyes

1. Start a case for **Boreal Energy** (20,000,000 → DIRECTOR). As **Chen**, open *Assess the request*:
   fill two facilities adding up to 20,000,000, covenants, a narrative, a condition; choose *Request
   more information* with a comment. As **Dana**, *Provide more information* is in the inbox; answer and
   *Resubmit*. Back to Chen: the assessment task is back with the additional information visible on the
   Request tab (add a *Read-only value* `additionalInformation` there first). Choose *Recommend
   approval*. Because the approver level was `DIRECTOR`, *Senior approval (MD)* appears for **Aisha**:
   confirm. For an analyst-level case (Thames, 3,000,000) the four-eyes task goes to **Chen** instead.
2. Start another case and wait 3 minutes without acting: *Chase overdue assessment* appears with high
   priority while the assessment task stays open (the inbox flags it overdue).
3. **Dashboard** → the case: the diagram shows the loop and the escalation path; the SLA tile counts the
   overdue task.

✔ **Phase 4 exit**: a real assessment form, a loop with the requester, four-eyes, escalation.

---

## Phase 5 — AI summary and booking

**You build**: an AI agent drafts the credit summary before the analyst sees the case (with a timeout
fallback), the approved limit is booked through the limits connector, the requester is informed.
**Concepts**: agents, set-case-data mapping, final connectors, end states, the dashboard.

### 5.1 The agent (developer step, 20 minutes)

Agents are small Python workers (`agents/`). Copy `agents/settlement_repair_agent.py` to
`agents/credit_summary_agent.py`: topic `ai-credit-summary`, read `legalName`, `sector`,
`internalRating`, `requestedAmount`, `totalExposure`, `purpose`, `adverseMediaHeadlines`, write
`aiSummary` (a short paragraph; with `ANTHROPIC_API_KEY` set the agent asks the model, otherwise it
composes a deterministic summary) and `aiConfidence` (0–1). Register it in
`engine-service/src/main/resources/application.yml` under `platform.agents` with those reads and writes,
restart the engine, start the agent. The editor's *AI agent task* then offers *AI credit summary*.

### 5.2 Process: summary before assessment, booking after approval

1. Between the join gateway of the screening and *Grade the risk*, insert an **AI agent task** `Draft
   credit summary` → *AI agent* **AI credit summary**. Boundary **timer** on it: *After* `90` seconds,
   *When the time is up* → **Stop the step and follow this path** → a *Set case data* step
   `aiSummary` ← `AI summary unavailable` → rejoin before *Grade the risk*.
2. Between the `Confirmed?` gateway's *APPROVE* path and the `Approved` end, insert the booking: a
   *Set case data* step `Prepare booking: volume` (*Set case data field* `expectedAnnualVolume`, *Copy
   from another field* on, *From field* `requestedAmount`), a second one `Prepare booking: rating`
   (`riskRating` ← `riskGrade`), then a **Connector** `Book the limit` → **Set up trading limits** (the
   panel shows *Reads* `clientId`, `expectedAnnualVolume`, `riskRating`, *Writes* `limitId`,
   `approvedLimit`), then a **Human task** `Confirm booking with the client`, *Form* a new small form
   `Limit booked` (`credit-limit-booked`: a *Case details* block `limitId`, `approvedLimit`,
   `counterparty.label`; *Decision buttons* `bookingConfirmed` with one option `DONE \| Done`), *Queue*
   `RELATIONSHIP_MANAGER`, then rename the end to `Approved and booked`.
3. **Forms** → *Credit assessment* → *Request* tab: add a **Note**, kind *Information*, title `AI
   summary ({{aiConfidence}})`, text `{{aiSummary}}`, visible when `aiSummary != null`. *Publish*.
4. *Check*, *Deploy* (version 5).

### 5.3 Run the whole flow and present it

Start a case as Dana → the agent writes the summary within seconds (or the fallback after 90 s) → the
analyst/director assesses with the summary on the first tab → four-eyes → the limit is booked and Dana
acknowledges. **Dashboard**: open cases, throughput, SLA rate, queue load; the case monitor shows the
complete path. This is the demo.

✔ **Phase 5 exit**: a complete, running credit limit workflow built in the browser (plus one Python
agent).

---

## Phase 6 (optional) — Reuse: periodic review

A second process `creditPeriodicReview` with a timer start (*Starts every* 1 year in life, 5 minutes in
the demo) that **calls** the assessment: a *Call process* step with *Process to call* → a small process
`creditAssessment` you extract from *Assess the request* + *Senior approval* (with *Pass all case data*
on, and *Copy as* mappings for `creditDecision` and `seniorDecision`). The same forms and the same three
rules tables serve both. This is the proof that the library of forms and rules is reusable.

---

## Keeping the files (make it part of the repository)

Everything you built is versioned in the registry (**Models** tab: every version with *Download*). To
make the use case part of the demo that *Load the demo models into this project* publishes:

1. Export: **Process** → *File* → *Export as file* → `credit-limit-request.bpmn20.xml`; **Rules** → each
   table → `credit-risk-grade.dmn`, `risk-appetite.dmn`, `credit-authority.dmn`; **Forms** → each form
   → `<key>.form.json`.
2. Put them under `usecases/credit-limit-request/{bpmn,dmn,forms,tests}/`; write a test file per table
   (shape as `usecases/credit-approval-routing/tests/approval-authority.tests.json`).
3. Register them in `platform-ui/src/usecases/catalog.ts` (a new entry in `USE_CASES`, imports like the
   others) and add the BPMN file to `platform-ui/src/modeler/validate.test.ts`.
4. `cd platform-ui && npm run validate -- ../usecases/credit-limit-request/bpmn/credit-limit-request.bpmn20.xml`,
   `npm test`, `cd engine-service && ./mvnw test`.
5. Commit.

---

## How to reuse this playbook as a template

1. Copy `use-case-template.md` (next to this file) to `docs/playbooks/<use-case>.md`.
2. Fill the **use case card** and the **variable dictionary** first; agree the names before building.
3. Keep the phase shape: *forms → rules → process → check & deploy → run → verify*. Phase 1 is always
   "the smallest running process"; add one concept per phase.
4. Every step names the tab, the exact labels, the values to type, and what you should see.
5. End each phase with an exit checklist and the files to export.

What is reusable across use cases: forms (pick them on any task), rules tables (any rules task), data
sources (any choice control), connectors and agents (any process). The form controls and display blocks
are the first pieces of the UI component library for end-user applications; dashboards follow.
