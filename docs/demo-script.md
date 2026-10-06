# Demo walkthrough

About 20 minutes. Everything runs locally; all data is synthetic. Start with `scripts/start-dev.ps1`
(or `.sh`), open http://localhost:5173, go to **Models** and open *Demo content* and press **Load the demo models into this project** (as Aisha, an administrator).

The persona menu (top right) switches whose inbox you see. There is no login yet; personas stand in
for users and their groups.

## 1. Credit approval routing (5 min): the analyst changes a rule, nobody redeploys code

1. **Start** > *New credit request*: Acme Energy Corp, 20,000,000, rating A. Submit.
2. Persona **Aisha (Managing director)**: the request is in her inbox. Open it: the form shows the
   request and the approver level the rules chose.
3. **Rules** > *Approval Authority*. Point out the table reads like a spreadsheet: lists like
   `"BB","B","CCC"` and ranges like `[10000000..50000000)`.
4. Press **Run tests (6)**: all pass. Now change rule 3's lower bound from `10000000` to `25000000`
   and run the tests again: one fails ("Exactly at the managing director threshold"), so the analyst
   sees the consequence before anything goes live. Put it back, or update the test, and **Deploy**.
5. Submit another 20,000,000 / A request: it now lands wherever the new table says. Running requests
   were not affected; only new ones use the new version. **Models** shows both versions.

What to say: routing logic is owned by the business, versioned, tested and audited, and changes take
minutes instead of a release cycle.

## 2. Client onboarding with KYC (8 min): humans, systems, AI and rules in one flow

1. **Process** > *KYC Review*. Walk the diagram: four checks in parallel (three system connectors and
   an AI document review), two rules tables, then auto-approval, analyst review or senior four-eyes.
   Note the timer on the AI step: if the agent does not answer in 90 seconds the case goes to a human.
2. **Start** > *New corporate client*. Three good stories, pick one or run all three:
   - **Clean**: "Maple Leaf Logistics Ltd", Canada, Corporate, owner "Jane Doe", all documents. Within
     seconds the case is approved automatically; persona **Dana (RM)** has *Confirm setup and welcome
     client* with a CRM client id and an approved limit filled in by the connectors.
   - **Sanctions**: "Embargo Trading LLC", any country. Persona **Priya (KYC analyst)** gets a
     high-priority review showing the sanctions match, the AI document summary and the rating HIGH.
     Approve it as a false positive; persona **Marcus (Senior)** must confirm (four-eyes). If Marcus
     rejects, Dana gets *Inform relationship manager of decline* instead.
   - **Incomplete documents**: any name, Entity type **SPV**, untick two documents. The AI review reports
     what is missing and the rules send it to an analyst with enhanced due diligence.
3. Wait two minutes on any analyst review: **Marcus** receives *Chase overdue KYC review*. That is the
   SLA escalation firing (demo SLAs are minutes; production would be hours).
4. **Rules** > *Country Risk*: move "KY" from the medium row to the low row, run tests (one fails,
   showing the test suite guards the change), deploy. Onboard a Cayman SPV and see it treated differently.

What to say: system integration, AI and human judgement are all steps in one governed process. The AI
cannot approve anything; it informs a rule or a person, and every step is in the audit trail.

## 3. Trade settlement exceptions (5 min): event-driven, straight-through where possible

1. **Start** > *Trade from settlement feed* > **Replay trade feed**: eight trades arrive at once.
2. **Dashboard**: matched trades settled straight through and are already "Completed"; the breaks are
   waiting in the ops queues.
3. Persona **Sam (Settlement operations)**: each break shows why it failed to match, the counterparty
   tier, hours to cutoff and the agent's suggested repair. The Zenith Capital trade never reached Sam:
   its missing settlement instructions were repaired automatically and it re-matched.
4. **Rules** > *Settlement Break Routing*: the urgency rule (`< 2` hours to cutoff) is why the Unknown
   Newco trade is priority 95. Change the threshold, test, deploy.
5. Leave a break open three minutes: persona **Lena (Ops supervisor)** gets *Escalate: cutoff at risk*.

What to say: the same platform handles high-volume, mostly automatic flows. Straight-through rate and
break ageing are visible live, and the desk's routing is a table the desk can change.

## 4. Building without code (6 min): the analyst makes a whole workflow

1. **Process** > click *Determine approval authority*: the panel says it is a **Rules task**, which table
   it runs, what it reads and what it writes; *Open table* jumps to the rules. Click the human task: form,
   queue, due-in, priority. Click the arrow out of a decision in *KYC Review*: the condition is built as
   field, operator, value. Nobody sees XML.
2. **Process** > **New** > *Limit breach escalation* > *Rules then route*. Configure each step from the
   panel; the list under the diagram says what is still missing until **Check** says "No problems found".
   **Save draft**: nothing runs on it. **Deploy**: it appears on the **Start** tab at once.
3. **Forms** > open *Trade ticket (gallery)*: tabs, a counterparty searched in the CRM API, a settlement account
   drop-down that depends on it, a calculated notional, an allocations grid
   with totals and an error note when the quantities do not add up, decision buttons; switch to **Test**
   and fill it in. Then **New** > *Waiver request*: drag an amount and a decision next to each other,
   add a reason with the rule *visible when decision = REJECT*, open **Variables** to see which case
   variables the step already has. **Publish**, then pick the form on any human task in the process editor.
4. **Models**: every version and draft, with *Open* and *Download*; **Upload** takes BPMN, DMN or form
   files made in another tool and saves them as drafts.
5. **Dashboard** > the cases table: filter by process or status, open a case: the diagram shows where it
   is, the timeline what happened, the Form tab completes the waiting task, and a supervisor persona can
   reassign, suspend, cancel or move it to another step.

What to say: the four things a vendor product sells (a properties panel, a form builder, a registry
with drafts, a case monitor) are here, on open-source components, and they all write standard files.

## Closing points

- Open standards (BPMN, DMN): models move to Flowable Enterprise unchanged and to Alfresco with small changes.
- Everything shown runs on Apache-2.0 / MIT components; no licence was needed for this.
- What a production build adds: single sign-on, PostgreSQL or Oracle, Kafka for the trade feed, the
  bank's design-system theme, the real systems behind the connectors, and the bank's LLM gateway.
