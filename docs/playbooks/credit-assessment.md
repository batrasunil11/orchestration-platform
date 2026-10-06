---
title: Playbook - Credit assessment generator (AI-drafted, analyst-reviewed)
subtitle: A full use case that shows nearly every capability of the platform, shipped ready to run and to rebuild
---

# Playbook: Credit assessment generator

A credit analyst sets up an assessment for a borrower and attaches the financial documents. The platform
extracts the documents, pulls the sector outlook and the financial ratios from two systems, loads the
assessment framework's six criteria, and hands **one section to the AI agent per criterion, all at the
same time**. The analyst reviews the drafts in a full-page workspace: edits each narrative, keeps the
`[n]` citations that point at the evidence, confirms or overrides the suggested rating (saying why),
and recommends. Rules decide the band and who approves; a second person approves; the assessment is
booked in the core credit system and the relationship manager is told. Everything is **synthetic**: the
criteria, the companies, the numbers and the "AI" (a deterministic agent that an optional model can
reword).

Unlike the first playbook, this one ships **built**: deploy it and run it in ten minutes (section 1), then
rebuild any part of it by hand to learn the platform (section 3). The capability checklist of the template
is fully ticked; the tutorial videos use this case.

Conventions: **Tab** names are the tabs of the application; *Button* and *field labels* are in italics;
values to type are in `code`.

## 0. The use case card

| | |
|---|---|
| **Goal** | Produce a cited, rated credit assessment of a borrower in a fraction of the time, with the analyst in control of every word and every rating. |
| **Trigger** | *New credit assessment* on the **Start** tab (form `ca-setup`). |
| **Actors and queues** | Dana, relationship manager (`RELATIONSHIP_MANAGER`, starts it, answers questions, is told the outcome); Omar, credit analyst (`CREDIT_ANALYST`, reviews); Chen, director (`DIRECTOR`); Aisha, MD (`MANAGING_DIRECTOR`); the committee (`CREDIT_COMMITTEE`). |
| **Outcomes** | *Approved and booked* (reference from the core system), *Declined*, *Chased* (escalation). |
| **Systems** | HTTP connectors defined in `application.yml` (visible under **Data → Connectors**): `assessmentCriteria`, `extractDocuments`, `marketOutlook`, `financialRatios`, `bookAssessment`, all against the mock systems of the engine. Data source **CRM clients**. AI agent `ai-draft-section` (`agents/assessment_draft_agent.py`). |
| **Rules** | `assessmentBand` (weighted score + cash-flow rating → band, committee flag), `assessmentRouting` (band, committee, exposure → approval queue and due date). |
| **SLAs** | Review due in 2 days (3 minutes in the demo for the escalation), approval due per the routing table. |
| **Process key** | `creditAssessment` |

### Variable dictionary

| Variable | Type | Set by | Read by |
|---|---|---|---|
| `counterparty` | record from the CRM source | start form | derived fields, links |
| `clientId`, `legalName`, `sector`, `currentExposure` | text / number | calculated on the start form | connectors, forms |
| `facilityType`, `requestedExposure`, `tenorMonths`, `purpose`, `documents` | choice, amount, number, text, list of files | start form | connectors, review, routing |
| `initiator` | user id | the engine (who started the case) | *Provide more information*, *Confirm with the client* |
| `caseReference` | text `CA-XXXXXXXX` | Set case data (generated reference) | every form, booking |
| `sections` | list of 6 criteria `{id, label, weight, description}` | connector `assessmentCriteria` (the whole reply) | the repeated sub-process |
| `extractedDocuments`, `outlook`, `ratios` | structures | connectors | the agent, the review's Overview tab |
| `section` | one criterion | the engine, inside the repeated sub-process | the agent |
| `narrative<Section>`, `rating<Section>`, `ratingDraft<Section>`, `evidence<Section>` | text, A–E, A–E, table | the agent (one set per section) | the review (prefilled, editable), the approval (read-only) |
| `draftsIncomplete` | yes/no | the timer fallback inside the sub-process | review note |
| `override<Section>`, `summary`, `weightedScore`, `indicativeBand`, `reviewComments`, `reviewDecision` | text, rich text, number, text, text, code | the review form | rules, routing, approval |
| `additionalInformation`, `additionalDocuments` | text, files | *Provide more information* | the review's Overview tab |
| `overallBand`, `committeeRequired` | text, yes/no | rules `assessmentBand` | routing, approval form |
| `reviewQueue`, `reviewDue` | text | rules `assessmentRouting` | the approval task's queue and due date |
| `approvalDecision`, `approvalComments` | code, text | approval form | the *Approved?* decision |
| `assessmentId`, `assessmentValidUntil` | text | connector `bookAssessment` | *Confirm with the client* |

## 1. Run it (ten minutes)

1. Start the platform: `.\scripts\dev.ps1 start` (engine, UI and the three agents, including the
   drafting agent). **Models** → *Demo content* → *Load the demo models into this project* (as an administrator) (the use case is registered: its six forms, two
   tables and the process deploy with the rest).
2. **Data → Connectors**: the five connectors of the case are listed under *Defined here or in
   application.yml*. Open *Fetch the financial ratios*, type `CL-100003` as `clientId`, *Try it*: the
   reply and the fields it writes (`ratios` = the whole reply) appear. This is what the process step calls.
3. As **Dana**, **Start** → *New credit assessment*: *Borrower* `Thames` (pick it; sector, exposure and
   the *Open in the CRM* link fill themselves), *Facility type* `Term loan`, *Requested exposure*
   `3000000`, *Tenor* `36`, drop two files into *Financial documents* (any PDF or text file), *Purpose*,
   *Submit*. ✔ "Started new credit assessment (case …)".
4. **Dashboard** → the case: the diagram shows the parallel gather, then *Draft each section* with six
   copies running; a few seconds later the review task. *Data* lists `sections`, `extractedDocuments`,
   `outlook`, `ratios`, and six `narrative…` / `rating…` / `evidence…` sets.
5. As **Omar**, **Inbox** → *Review the assessment* → *Pick up*. One tab per criterion: the narrative
   (editable rich text with the `[n]` markers), the suggested rating pre-selected, the *Evidence* table.
   Change *Cash flow and leverage* from A to B: *Why the rating differs from the draft* appears. The
   *Summary* tab shows the **weighted score** and the **indicative band** follow your ratings. Fill the
   summary, *Decision* → *Recommend for approval*.
6. Rules run: the band and the approver are decided (`GOOD`, `CREDIT_ANALYST` for this case; a Shipping
   borrower with weak ratios goes to the committee). *Approve the assessment* appears in that queue, with
   the analyst's summary, ratings and narratives read-only. *Approve*.
7. The booking connector returns `ASMT-…`; as **Dana**, *Confirm with the client* shows it. *Done*.
   **Dashboard** → *Status: Completed* → the case's timeline.
8. Try the branches: *Ask the relationship manager* sends a task **to whoever started the case**
   (`${initiator}`) and comes back to the review with the answer on the Overview tab; *Regenerate the
   drafts* runs the sub-process again; leaving the review for 3 minutes creates *Chase the overdue review*
   for a director while the review stays open; **Dashboard → Actions → Send "cancelGeneration"** while the
   drafts are being written abandons them and goes straight to the review.

## 2. What it shows, and where

| Capability | Where to look |
|---|---|
| Autocomplete from a data source with the whole record; calculated fields reading into it | start form: *Borrower*, *Sector*, *Current exposure* |
| **File upload** (several files, accepted types, size limit); files shown as links later | start form *Financial documents*; the review's Overview |
| **Link** with case values, **action button** calling a data source | *Open in the CRM*; *Refresh client record* on the Overview tab |
| Generated reference | *Give the case a reference* (Set case data → Generate a reference, prefix `CA-`) |
| **HTTP connectors defined without code**, whole-reply mapping (`sections = .`), skip-on-error | the five connectors; *Fetch the sector outlook* carries on if the market service is down |
| Parallel gather | the + gateways around the three connectors |
| **Repeat for each item** (sub-process over `sections`, all at once), AI agent per item, timer fallback | *Draft each section*; the badge *for each section*; *No draft in time* |
| **Message event** on a step | *Generation cancelled* on the sub-process; Dashboard → *Send "cancelGeneration"* |
| Full-page form with tabs, rich text, toggle-button ratings, read-only tables, rules (visible / required) | the review |
| Calculated score with FEEL over six fields, indicative band with `if … then … else` | the Summary tab |
| Decision buttons, loop back to the requester (`${initiator}`), regeneration loop | *Outcome?* |
| Rules tables with saved tests; `${reviewQueue}` as the queue, `${reviewDue}` as the due date, a priority expression | **Rules** → *Assessment band*, *Assessment routing* → *Run tests*; *Approve the assessment* |
| Four-eyes approval with the analyst's work read-only | the approval form |
| Booking connector with a JSON body built from case data | *Book the assessment* |
| Timer escalation that keeps the step | *Overdue* → *Chase the overdue review* |
| Pick up / put back, "yours" and "Omar is on it" | the inbox |
| **App component** and an action button that **tells the application** | the review's Overview: the exposure chart; *Open the client file* (a notice in the platform, the client page in the Credit desk app) |
| **Dashboard settings**: a status in business words by step, a column, a filter | Dashboard → *Credit assessment generator* → *Settings* (*Drafting* when a case is on *Draft each section*) |
| The same use case in an **end-user application** | `.\scripts\dev.ps1 start app`, http://localhost:5175 → *Credit assessments*, *My work* |

## 3. Rebuild it by hand (learning path)

Each step can be done in the browser and compared with the shipped version (open the shipped model next to
yours; export both and diff if you like). Do them in order; each is independent of the others.

1. **A connector from an API** — **Data → Connectors → New**: name `myRatios`, URL
   `{self}/mock/financials/ratios?clientId={clientId}`, *Try it* with `CL-100003`, click `netDebtToEbitda`
   and `interestCover` in the reply to map them, *Save*. In the process, click *Fetch the financial
   ratios*, pick `myRatios`: *Reads* and *Writes* change.
2. **The start form** — **Forms → New** `My assessment setup`: follow the ca-setup layout (section 2 of
   `ca-setup.form.json` is readable); the *File upload* control is in the *Rich* group; the *Link* and the
   *Action button* in *Display*. *Test*: pick a borrower, upload a file, see the record.
3. **The repeated sub-process** — **Process → New** from *Empty*; palette *Group of steps*; inside it an
   *AI agent task* with topic `ai-draft-section` and a 90-second timer fallback; on the group, *Repeat for
   each item of a list*: list `sections`, item `section`. *Check* tells you the list is not provided until a
   connector step before the group writes it.
4. **The review form** — one tab per section: *Rich text* `narrativeBusinessProfile`, *Choice*
   `ratingBusinessProfile` shown as buttons with options `A`…`E`, *Long text* `overrideBusinessProfile`
   visible when `ratingBusinessProfile != ratingDraftBusinessProfile`, a collapsible *Section* with a
   read-only *Table* `evidenceBusinessProfile` (`n | # | number`, `source | Source`, `page | Page / as of`,
   `excerpt | Excerpt`). The *Summary* tab's *Calculated* `weightedScore`:
   `(100 - 20 * string length(substring before("ABCDE", ratingBusinessProfile))) * 0.15 + …` (six terms).
5. **The rules** — **Rules → New** `My band`: inputs `weightedScore` (number), `ratingCashFlowLeverage`
   (string); outputs `overallBand` (string), `committeeRequired` (boolean); rows as in section 0 of
   `assessmentBand.dmn`. *Run tests* with the shipped test file loaded from *File → Import*.
6. **The routing and the four-eyes** — a *Decision* after the review; *Approve the assessment* with
   *Queue* `${reviewQueue}`, *Due in* an expression `${reviewDue}`, *Priority*
   `${committeeRequired ? 80 : 50}`.
7. **Messages** — an *intermediate event* on the border of the group, wrench → *Message boundary event*,
   name `cancelGeneration`; start a case and send it from the Dashboard.

## 4. Keeping the files

`usecases/credit-assessment/{bpmn,dmn,forms,tests}` are the source of truth. The six forms are generated
through the form model by `platform-ui/src/forms/creditAssessmentForms.gen.test.ts` (`GENERATE=1 npx vitest run
src/forms/creditAssessmentForms.gen.test.ts`), which guarantees they open in the designer; edit them there or
in the designer and export. They they are registered in
`platform-ui/src/usecases/catalog.ts` and checked by `npm test` (form round-trips, validation),
`./mvnw test` (`CreditAssessmentIT`: six drafts in parallel, the RM loop, routing, booking; the
cancellation message) and `npm run check:assessment` (the screens, with the agent running). The agent's
unit tests: `cd agents && python -m unittest test_assessment_draft_agent`.
