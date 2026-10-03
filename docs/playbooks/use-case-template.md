---
title: Playbook template - <use case name>
subtitle: Copy this file to docs/playbooks/<use-case>.md and fill it in before building
---

# Playbook: <use case name>

<One paragraph: what the workflow does and for whom. Each phase below ends with a process you can start,
work from the inbox and watch in the case monitor; later phases add concepts, nothing is thrown away.>

Conventions: **Tab** names are the tabs of the application; *Button* and *field labels* are in italics;
values to type are in `code`. "✔ You should see" says what success looks like; "If not" says what to
check. Technical names are fixed so the phases fit together: keep them exactly.

A list of options shown in a table with commas between the items (for example `REVOLVER \| Revolving credit`, `TERM \| Term loan`) goes into the *Options* box **one item per line**: type the first, press **Enter**, type the next. Do not type the commas.

## 0. The use case card

| | |
|---|---|
| **Goal** | |
| **Trigger** | <which start form, event or timer> |
| **Actors and queues** | <persona (group), …> |
| **Outcomes** | <end states> |
| **Systems** | <data sources, connectors, agents; which exist, which a developer adds> |
| **Rules** | <rules tables and what each decides> |
| **SLAs** | <due dates and escalations> |
| **Process key** | `<camelCaseKey>` |

### Variable dictionary

| Variable | Type | Set by | Read by | Phase |
|---|---|---|---|---|
| | | | | |

### Naming conventions

Process keys and variables `camelCase`; form keys `kebab-case` prefixed with the process; rules table
keys `camelCase`, outputs = variable names; codes `UPPER_SNAKE`; queues = the personas' group names.

### Before you start

1. Start everything, open the UI, **Models** → *Deploy all demo models* (once).
2. **Data** → check the data sources the forms will use; *Try it* on each.

---

## Phase 1 — <the smallest running process>

**You build**: <start form, one task form, process with one human task>.
**Concepts**: <list>.

### 1.1 <Form>

Steps with the exact tab, labels and values. Fields as a table:

| Control (palette) | Label | Field name | Settings (General / Rules / Validation) | Width |
|---|---|---|---|---|
| | | | | |

✔ You should see … · If not …

### 1.2 <Rules>
### 1.3 <Process> — start form on the start event; form, queue, due-in, priority on each task; *Check*; *Deploy*
### 1.4 Run it — **Start** → **Inbox** (persona) → **Dashboard** (case monitor: Overview, Form, Data)

✔ **Phase 1 exit**: <checklist>. Export the files (*File* → *Export as file*).

**If not** — <the two or three most likely mistakes and where to look>

---

## Phase 2 — <one new concept>

Same shape: forms → rules → process → check & deploy → run → verify → exit checklist.

## Phase 3 — …

---

## Keeping the files

Export → `usecases/<use-case>/{bpmn,dmn,forms,tests}/` → register in `platform-ui/src/usecases/catalog.ts`
and `platform-ui/src/modeler/validate.test.ts` → `npm run validate`, `npm test`, `./mvnw test` → commit.
