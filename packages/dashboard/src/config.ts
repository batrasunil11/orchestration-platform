// Dashboard settings of a process: what the platform publishes (see /api/dashboards) completed with
// defaults, so a dashboard works for a process nobody configured yet.
import type { DashboardColumn, DashboardConfig, DashboardFilter, DashboardStatus, DashboardTemplate } from '@orchestration/client';

/** Which case data fields name a case, in the order tried; the first one present is the subject */
export const DEFAULT_SUBJECT = ['legalName', 'tradeId', 'clientName', 'counterparty', 'requestReference', 'caseReference', 'subject', 'borrower'];

export const TEMPLATES: { value: DashboardTemplate; label: string; description: string }[] = [
  { value: 'work', label: 'My work', description: 'The tasks of the person looking, their queues first; open a task and complete it here.' },
  { value: 'cases', label: 'Cases', description: 'Every case of the process in a grid: status, step, who has it, the configured fields; filters and search; a detail drawer.' },
  { value: 'operations', label: 'Operations', description: 'Numbers at the top, the cases and the open tasks, what waits in each queue and on each step.' },
  { value: 'team', label: 'Team', description: 'Who has what: tasks by person and by queue, workload, overdue; supervisors reassign from here.' },
  { value: 'analytics', label: 'Analytics', description: 'Throughput over time, cycle times, outcomes and status distribution, over a chosen period.' }
];

export const STATUS_COLOURS: Record<NonNullable<DashboardStatus['colour']>, string> = {
  default: 'default',
  primary: 'primary',
  secondary: 'secondary',
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error'
};

/** Settings for a process nobody configured: engine statuses only, the usual subject fields, no extra columns */
export const defaultConfig = (processKey: string, title?: string): DashboardConfig => ({
  kind: 'dashboard',
  processKey,
  title,
  subject: DEFAULT_SUBJECT,
  columns: [],
  statuses: [],
  filters: [],
  charts: [],
  defaultTemplate: 'operations'
});

/** Published settings completed with the defaults for whatever they leave out */
export function withDefaults(config: Partial<DashboardConfig> | null | undefined, processKey: string): DashboardConfig {
  const base = defaultConfig(processKey);
  if (!config) return base;
  return {
    ...base,
    ...config,
    kind: 'dashboard',
    processKey,
    subject: config.subject?.length ? config.subject : base.subject,
    columns: config.columns ?? [],
    statuses: config.statuses ?? [],
    filters: config.filters ?? [],
    charts: config.charts ?? []
  };
}

/**
 * The configured status a case is in, if any: the first whose steps include one of the case's current
 * steps (by id or name), or whose variable has the given value. Finished cases never get one.
 */
export function configuredStatus(statuses: DashboardStatus[], currentStepIds: string[], currentStepNames: string[], variables: Record<string, unknown>, ended: boolean): DashboardStatus | null {
  if (ended) return null;
  for (const status of statuses) {
    const steps = status.when?.steps ?? [];
    if (steps.length && steps.some((s) => currentStepIds.includes(s) || currentStepNames.includes(s))) return status;
    const v = status.when?.variable;
    if (v && v.name && String(variables[v.name]) === String(v.equals) && variables[v.name] !== undefined) return status;
  }
  return null;
}

/** A readable label for a field name: requestedExposure -> Requested exposure */
export const fieldLabel = (field: string) =>
  field
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.]/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

export const columnLabel = (c: DashboardColumn) => c.label || fieldLabel(c.field);
export const filterLabel = (f: DashboardFilter) => f.label || fieldLabel(f.field);
