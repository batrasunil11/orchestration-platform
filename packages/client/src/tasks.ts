// Tasks: the inbox's queries, picking up and completing, and what the case monitor needs per task.
import { query, type Transport } from './http';
import type { EngineTask, EngineVariable, HistoricTask, IdentityLink, Page } from './types';

/** Maps form values to typed engine variables; arrays and objects travel as JSON. */
export function toVariables(values: Record<string, unknown>): EngineVariable[] {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => {
      if (typeof value === 'number') {
        return { name, type: Number.isInteger(value) && Math.abs(value) < 2 ** 31 ? 'integer' : 'double', value };
      }
      if (typeof value === 'boolean') {
        return { name, type: 'boolean', value };
      }
      if (value !== null && typeof value === 'object') {
        return { name, type: 'json', value };
      }
      return { name, type: 'string', value: value === null ? null : String(value) };
    });
}

const PAGE = { size: 200, sort: 'createTime', order: 'desc' };

export function tasksApi(t: Transport) {
  const list = (params: Record<string, string | number | boolean | undefined>) => t.get<Page<EngineTask>>(`/process-api/runtime/tasks${query({ ...PAGE, ...params, tenantId: t.tenant })}`);

  return {
    /**
     * Tasks in the given queues (unassigned, or picked up by anyone in the queue) plus the ones assigned to
     * the user. No queues means every open task.
     */
    async inbox(candidateGroups: string[], assignee: string | null = t.user): Promise<EngineTask[]> {
      if (candidateGroups.length === 0) return (await list({})).data;
      const pages = await Promise.all([
        ...candidateGroups.map((group) => list({ candidateGroup: group })),
        // a picked-up task leaves the candidate-group query; the queue still sees it through ignoreAssignee
        ...candidateGroups.map((group) => list({ candidateGroup: group, ignoreAssignee: true }).catch(() => ({ data: [], total: 0 }) as Page<EngineTask>)),
        ...(assignee ? [list({ assignee })] : [])
      ]);
      const seen = new Set<string>();
      return pages
        .flatMap((p) => p.data)
        .filter((task) => (seen.has(task.id) ? false : (seen.add(task.id), true)))
        .sort((a, b) => b.createTime.localeCompare(a.createTime));
    },

    /** Every open task, optionally of one process */
    all: (processDefinitionKey?: string) => list({ processDefinitionKey }).then((p) => p.data),

    get: (taskId: string) => t.get<EngineTask>(`/process-api/runtime/tasks/${taskId}`),

    /** Local and process-scope variables of a task, as a plain object. */
    async variables(taskId: string): Promise<Record<string, unknown>> {
      const variables = await t.get<EngineVariable[]>(`/process-api/runtime/tasks/${taskId}/variables`);
      return Object.fromEntries(variables.map((v) => [v.name, v.value]));
    },

    /** Candidate groups of a task (from its identity links). */
    async groups(taskId: string): Promise<string[]> {
      const links = await t.get<IdentityLink[]>(`/process-api/runtime/tasks/${taskId}/identitylinks`);
      return links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group as string);
    },

    identityLinks: (taskId: string) => t.get<IdentityLink[]>(`/process-api/runtime/tasks/${taskId}/identitylinks`),

    complete: (taskId: string, values: Record<string, unknown>) => t.post<void>(`/process-api/runtime/tasks/${taskId}`, { action: 'complete', variables: toVariables(values) }),

    /** Picks a task up for the current user; the engine refuses (409) when someone else already has it */
    claim: (taskId: string) => t.post<void>(`/api/cases/tasks/${taskId}/claim`),

    unclaim: (taskId: string) => t.post<void>(`/api/cases/tasks/${taskId}/unclaim`),

    update: (taskId: string, changes: { assignee?: string | null; dueDate?: string | null; priority?: number }) => t.put<EngineTask>(`/process-api/runtime/tasks/${taskId}`, changes),

    finished: (processDefinitionKey?: string) =>
      t.get<Page<HistoricTask>>(`/process-api/history/historic-task-instances${query({ finished: true, size: 500, sort: 'endTime', order: 'desc', processDefinitionKey, tenantId: t.tenant })}`).then((p) => p.data)
  };
}

export type TasksApi = ReturnType<typeof tasksApi>;
