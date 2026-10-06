# @orchestration/dashboard

Dashboards over the platform's processes, for any React application: case and task grids with filters,
the case detail (diagram with progress, timeline, form, data, supervisor actions), statistics and charts,
arranged by ready-made templates. The platform's own Inbox and Dashboard tabs are made of this package.

```tsx
import { createClient } from '@orchestration/client';
import { PlatformProvider } from '@orchestration/forms';
import { ProcessDashboard, WorkInbox } from '@orchestration/dashboard';
import '@orchestration/forms/style.css';
import '@orchestration/dashboard/style.css';

const client = createClient({ baseUrl: 'https://engine.example.com', project: 'demo', user: 'credit-analyst', scopeCasesToProject: true });

<PlatformProvider client={client}>
  <ProcessDashboard processKey="creditAssessment" template="operations" />   {/* one process */}
  <ProcessDashboard template="cases" />                                       {/* every process of the project */}
  <WorkInbox />                                                                {/* the user's tasks, with the form */}
</PlatformProvider>
```

## Templates

| `template`   | What it shows                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `work`       | The viewer's tasks (mine / my queues / everyone), then the cases they are involved in; a task opens and completes in a drawer |
| `cases`      | Every case in a grid: subject, status, step, who has it, due, started, the configured columns; filters by status and case data; search; CSV |
| `operations` | Stat tiles, the cases, the open tasks, waiting by queue and by step                                 |
| `team`       | Tasks per person and per queue, every open task; supervisors reassign from the case detail          |
| `analytics`  | Started and finished per day, cycle times, status distribution, tasks on time vs late, configured outcome charts |

Leave `template` out and the process's published settings decide (`defaultTemplate`), else `operations`.

## Settings per process

The platform publishes **dashboard settings** per process (Dashboard → Settings): statuses in business
words (by the step the case is on, or by a value in its data), the case data fields shown as columns and
offered as filters, the subject fields, extra charts and the default template. `ProcessDashboard` reads
them from `GET /api/dashboards/{processKey}`; pass `config` to override or to work without any.

```ts
{ kind: 'dashboard', processKey: 'creditAssessment', subject: ['legalName'],
  columns: [{ field: 'requestedExposure', label: 'Exposure', type: 'amount' }],
  statuses: [{ id: 'drafting', label: 'Drafting', colour: 'info', when: { steps: ['draftSections'] } },
             { id: 'declined', label: 'Declined', when: { variable: { name: 'decision', equals: 'DECLINE' } } }],
  filters: [{ field: 'sector', type: 'choice' }], charts: [{ kind: 'outcome', field: 'decision' }], defaultTemplate: 'operations' }
```

A case with no matching status keeps the engine's words (waiting on a person, waiting on a system, running,
suspended, completed, cancelled).

## Who is looking

`viewer={{ user, groups, supervisor }}` says whose tasks are "mine", which queues are "my queues" and whether
the supervisor actions (reassign, suspend, cancel, move, messages) show. Left out, the client's user is
looked up in the directory; no user means an overview of every queue.

## Blocks

Compose your own page from `useProcessSnapshot(processKey)` (one round of engine calls, refreshed on a
timer) and the blocks: `CaseGrid`, `TaskGrid`, `CaseDetail` / `CaseDetailDrawer`, `StatTiles`, `BarsChart`,
`ThroughputChart`, `SlaChart`, with the pure helpers in `stats` (`statsOf`, `byQueue`, `byStep`,
`throughput`, `cycleTimes`, …) and `caseModel` (`buildRows`, `filterRows`).

## Dependencies

React, MUI and Emotion are peers (the host owns the theme; the grid follows it through `gridTheme`).
AG Grid community, MUI X Charts and bpmn-js (for the read-only diagram) are bundled dependencies.
