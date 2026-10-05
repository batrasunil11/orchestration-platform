import { type EngineTask, type HistoricActivity, type HistoricCase } from '@orchestration/client';
// Turns the engine's runtime and history answers into rows for the case monitor. Pure functions,
// so the status logic is unit-tested without a browser or an engine.

export type CaseStatus = 'person' | 'system' | 'running' | 'suspended' | 'completed' | 'cancelled';

export const STATUS_LABELS: Record<CaseStatus, string> = {
  person: 'Waiting on a person',
  system: 'Waiting on a system or agent',
  running: 'Running',
  suspended: 'Suspended',
  completed: 'Completed',
  cancelled: 'Cancelled'
};

export type StatusFilter = 'all' | 'open' | 'overdue' | CaseStatus;

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'open', label: 'Open (running)' },
  { value: 'person', label: STATUS_LABELS.person },
  { value: 'system', label: STATUS_LABELS.system },
  { value: 'overdue', label: 'Overdue' },
  { value: 'suspended', label: STATUS_LABELS.suspended },
  { value: 'completed', label: STATUS_LABELS.completed },
  { value: 'cancelled', label: STATUS_LABELS.cancelled },
  { value: 'all', label: 'All' }
];

export interface CaseRow {
  id: string;
  key: string;
  processName: string;
  processDefinitionId: string;
  subject: string;
  started: string;
  ended: string | null;
  status: CaseStatus;
  overdue: boolean;
  currentSteps: string[];
  queues: string[];
  assignee: string | null;
  dueDate: string | null;
  variables: Record<string, unknown>;
  tasks: EngineTask[];
}

/** Which variable names a case in the demo use cases; the first present one is the row's subject */
export const SUBJECT_KEYS = ['legalName', 'tradeId', 'clientName', 'counterparty', 'requestReference', 'caseReference'];

export const definitionKey = (definitionId: string) => definitionId.split(':')[0];

export function subjectOf(variables: Record<string, unknown>, businessKey: string | null, id: string): string {
  for (const key of SUBJECT_KEYS) {
    const value = variables[key];
    if (value !== undefined && value !== null && value !== '') return String(value);
  }
  return businessKey ?? id.slice(0, 8);
}

/** Activity types that mean the engine, not a person, is working on the case */
const SYSTEM_TYPES = new Set([
  'serviceTask',
  'callActivity',
  'subProcess',
  'receiveTask',
  'sendTask',
  'scriptTask',
  'businessRuleTask',
  'intermediateCatchEvent',
  'boundaryEvent',
  'eventSubProcess'
]);

export function statusOf(c: HistoricCase, tasks: EngineTask[], openActivities: HistoricActivity[], suspended: boolean): CaseStatus {
  if (c.endTime) return c.deleteReason ? 'cancelled' : 'completed';
  if (suspended) return 'suspended';
  if (tasks.length > 0) return 'person';
  if (openActivities.some((a) => SYSTEM_TYPES.has(a.activityType))) return 'system';
  return 'running';
}

export function buildRows(
  cases: HistoricCase[],
  openActivities: HistoricActivity[],
  tasks: EngineTask[],
  taskGroups: Record<string, string[]>,
  suspendedIds: Set<string>,
  now = Date.now()
): CaseRow[] {
  const tasksByCase = new Map<string, EngineTask[]>();
  tasks.forEach((t) => tasksByCase.set(t.processInstanceId, [...(tasksByCase.get(t.processInstanceId) ?? []), t]));
  const openByCase = new Map<string, HistoricActivity[]>();
  openActivities.forEach((a) => openByCase.set(a.processInstanceId, [...(openByCase.get(a.processInstanceId) ?? []), a]));

  return cases
    .filter((c) => !c.superProcessInstanceId) // sub-cases (for example KYC review) are shown under their parent
    .map((c) => {
      const caseTasks = tasksByCase.get(c.id) ?? [];
      const open = openByCase.get(c.id) ?? [];
      const variables = Object.fromEntries((c.variables ?? []).map((v) => [v.name, v.value]));
      const dueDates = caseTasks.map((t) => t.dueDate).filter((d): d is string => Boolean(d)).sort();
      const status = statusOf(c, caseTasks, open, suspendedIds.has(c.id));
      return {
        id: c.id,
        key: definitionKey(c.processDefinitionId),
        processName: c.processDefinitionName ?? definitionKey(c.processDefinitionId),
        processDefinitionId: c.processDefinitionId,
        subject: subjectOf(variables, c.businessKey, c.id),
        started: c.startTime,
        ended: c.endTime,
        status,
        overdue: !c.endTime && dueDates.length > 0 && new Date(dueDates[0]).getTime() < now,
        currentSteps: [...new Set(open.map((a) => a.activityName || a.activityId))],
        queues: [...new Set(caseTasks.flatMap((t) => taskGroups[t.id] ?? []))],
        assignee: caseTasks.find((t) => t.assignee)?.assignee ?? null,
        dueDate: dueDates[0] ?? null,
        variables,
        tasks: caseTasks
      };
    });
}

export interface CaseFilter {
  processKey: string; // '' = all
  status: StatusFilter;
  search: string;
}

export function filterRows(rows: CaseRow[], filter: CaseFilter): CaseRow[] {
  const search = filter.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter.processKey && r.key !== filter.processKey) return false;
    switch (filter.status) {
      case 'all':
        break;
      case 'open':
        if (r.ended) return false;
        break;
      case 'overdue':
        if (!r.overdue) return false;
        break;
      default:
        if (r.status !== filter.status) return false;
    }
    if (search) {
      const haystack = [r.subject, r.id, r.processName, ...r.currentSteps, ...r.queues, r.assignee ?? ''].join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}
