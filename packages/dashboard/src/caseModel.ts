// Turns the engine's runtime and history answers into rows for the dashboards. Pure functions, so the
// status logic is unit-tested without a browser or an engine.
import type { DashboardConfig, DashboardStatus, EngineTask, HistoricActivity, HistoricCase } from '@orchestration/client';
import { configuredStatus, DEFAULT_SUBJECT } from './config';

/** The engine's own view of where a case is */
export type CaseStatus = 'person' | 'system' | 'running' | 'suspended' | 'completed' | 'cancelled';

export const STATUS_LABELS: Record<CaseStatus, string> = {
  person: 'Waiting on a person',
  system: 'Waiting on a system or agent',
  running: 'Running',
  suspended: 'Suspended',
  completed: 'Completed',
  cancelled: 'Cancelled'
};

export const STATUS_COLOR: Record<CaseStatus, 'primary' | 'default' | 'success' | 'warning'> = {
  person: 'primary',
  system: 'default',
  running: 'default',
  suspended: 'warning',
  completed: 'success',
  cancelled: 'default'
};

/** Built-in filters; a configured status filters by its id (prefixed with "status:") */
export type StatusFilter = 'all' | 'open' | 'overdue' | 'mine' | CaseStatus | `status:${string}`;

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

/** The status filters for a process: the configured statuses first, then the engine's */
export const statusFilters = (statuses: DashboardStatus[]): { value: StatusFilter; label: string }[] => [
  ...statuses.map((s) => ({ value: `status:${s.id}` as StatusFilter, label: s.label })),
  ...STATUS_FILTERS
];

export interface CaseRow {
  id: string;
  key: string;
  processName: string;
  processDefinitionId: string;
  subject: string;
  started: string;
  ended: string | null;
  durationMs: number | null;
  status: CaseStatus;
  /** The configured status the case is in, when the settings define one that matches */
  configured: DashboardStatus | null;
  /** What to show as the status: the configured label, else the engine's */
  statusLabel: string;
  overdue: boolean;
  currentSteps: string[];
  currentStepIds: string[];
  queues: string[];
  assignee: string | null;
  dueDate: string | null;
  variables: Record<string, unknown>;
  tasks: EngineTask[];
}

/** Which variable names a case in the demo use cases; the first present one is the row's subject */
export const SUBJECT_KEYS = DEFAULT_SUBJECT;

export const definitionKey = (definitionId: string) => definitionId.split(':')[0];

export function subjectOf(variables: Record<string, unknown>, businessKey: string | null, id: string, keys: string[] = SUBJECT_KEYS): string {
  for (const key of keys) {
    const value = variables[key];
    if (value !== undefined && value !== null && value !== '') return typeof value === 'object' ? labelOfRecord(value as Record<string, unknown>) : String(value);
  }
  return businessKey ?? id.slice(0, 8);
}

/** A record stored by an autocomplete ({ value, label, ... }) names itself by its label */
const labelOfRecord = (record: Record<string, unknown>) => String(record.label ?? record.name ?? record.value ?? JSON.stringify(record));

/** Activity types that mean the engine, not a person, is working on the case */
const SYSTEM_TYPES = new Set(['serviceTask', 'callActivity', 'subProcess', 'receiveTask', 'sendTask', 'scriptTask', 'businessRuleTask', 'intermediateCatchEvent', 'boundaryEvent', 'eventSubProcess']);

export function statusOf(c: HistoricCase, tasks: EngineTask[], openActivities: HistoricActivity[], suspended: boolean): CaseStatus {
  if (c.endTime) return c.deleteReason ? 'cancelled' : 'completed';
  if (suspended) return 'suspended';
  if (tasks.length > 0) return 'person';
  if (openActivities.some((a) => SYSTEM_TYPES.has(a.activityType))) return 'system';
  return 'running';
}

export interface BuildOptions {
  now?: number;
  /** The dashboard settings: subject fields and configured statuses */
  config?: Pick<DashboardConfig, 'subject' | 'statuses'> | null;
}

export function buildRows(cases: HistoricCase[], openActivities: HistoricActivity[], tasks: EngineTask[], taskGroups: Record<string, string[]>, suspendedIds: Set<string>, options: BuildOptions | number = {}): CaseRow[] {
  // older callers passed `now` directly
  const { now = Date.now(), config = null } = typeof options === 'number' ? { now: options } : options;
  const tasksByCase = new Map<string, EngineTask[]>();
  tasks.forEach((t) => tasksByCase.set(t.processInstanceId, [...(tasksByCase.get(t.processInstanceId) ?? []), t]));
  const openByCase = new Map<string, HistoricActivity[]>();
  openActivities.forEach((a) => openByCase.set(a.processInstanceId, [...(openByCase.get(a.processInstanceId) ?? []), a]));
  const subjectKeys = config?.subject?.length ? config.subject : SUBJECT_KEYS;
  const statuses = config?.statuses ?? [];

  return cases
    .filter((c) => !c.superProcessInstanceId) // sub-cases (for example KYC review) are shown under their parent
    .map((c) => {
      const caseTasks = tasksByCase.get(c.id) ?? [];
      const open = openByCase.get(c.id) ?? [];
      const variables = Object.fromEntries((c.variables ?? []).map((v) => [v.name, v.value]));
      const dueDates = caseTasks.map((t) => t.dueDate).filter((d): d is string => Boolean(d)).sort();
      const status = statusOf(c, caseTasks, open, suspendedIds.has(c.id));
      const currentSteps = [...new Set(open.map((a) => a.activityName || a.activityId))];
      const currentStepIds = [...new Set(open.map((a) => a.activityId))];
      const configured = configuredStatus(statuses, currentStepIds, currentSteps, variables, Boolean(c.endTime));
      return {
        id: c.id,
        key: definitionKey(c.processDefinitionId),
        processName: c.processDefinitionName ?? definitionKey(c.processDefinitionId),
        processDefinitionId: c.processDefinitionId,
        subject: subjectOf(variables, c.businessKey, c.id, subjectKeys),
        started: c.startTime,
        ended: c.endTime,
        durationMs: c.durationInMillis ?? (c.endTime ? new Date(c.endTime).getTime() - new Date(c.startTime).getTime() : null),
        status,
        configured,
        statusLabel: configured?.label ?? STATUS_LABELS[status],
        overdue: !c.endTime && dueDates.length > 0 && new Date(dueDates[0]).getTime() < now,
        currentSteps,
        currentStepIds,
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
  /** Case data field -> value it must have (a choice filter) or text it must contain (a text filter) */
  variables?: Record<string, string>;
  /** For the "mine" status: the user and their queues */
  viewer?: { user: string | null; groups: string[] };
}

const matchesVariable = (value: unknown, wanted: string): boolean => {
  if (wanted === '') return true;
  if (value === undefined || value === null) return false;
  const text = typeof value === 'object' ? labelOfRecord(value as Record<string, unknown>) + ' ' + JSON.stringify(value) : String(value);
  return text.toLowerCase().includes(wanted.toLowerCase());
};

export function filterRows(rows: CaseRow[], filter: CaseFilter): CaseRow[] {
  const search = filter.search.trim().toLowerCase();
  const variables = Object.entries(filter.variables ?? {}).filter(([, v]) => v !== undefined && v !== '');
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
      case 'mine': {
        const viewer = filter.viewer;
        if (!viewer) break;
        const mine = r.tasks.some((t) => (viewer.user && t.assignee === viewer.user) || (!t.assignee && r.queues.some((q) => viewer.groups.includes(q))));
        if (!mine) return false;
        break;
      }
      default:
        if (filter.status.startsWith('status:')) {
          if (r.configured?.id !== filter.status.slice('status:'.length)) return false;
        } else if (r.status !== filter.status) return false;
    }
    if (variables.some(([field, wanted]) => !matchesVariable(r.variables[field], wanted))) return false;
    if (search) {
      const haystack = [r.subject, r.id, r.processName, r.statusLabel, ...r.currentSteps, ...r.queues, r.assignee ?? '', ...Object.values(r.variables).map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v)))].join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

/** The values seen for a field across rows, for a choice filter nobody configured options for */
export function valuesSeen(rows: CaseRow[], field: string, limit = 50): string[] {
  const seen = new Map<string, number>();
  rows.forEach((r) => {
    const v = r.variables[field];
    if (v === undefined || v === null || v === '') return;
    const text = typeof v === 'object' ? labelOfRecord(v as Record<string, unknown>) : String(v);
    seen.set(text, (seen.get(text) ?? 0) + 1);
  });
  return [...seen.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([v]) => v);
}

/** Whether a person may work a task sitting in these queues: in one of their groups, assigned to them, or no groups = everyone */
export const canWork = (viewer: { user: string | null; groups: string[] }, queues: string[], assignee: string | null) =>
  viewer.groups.length === 0 || (viewer.user !== null && assignee === viewer.user) || queues.some((q) => viewer.groups.includes(q));
