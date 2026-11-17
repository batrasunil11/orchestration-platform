// Tasks: the inbox's queries, picking up and completing, and what the case monitor needs per task.
// Every call goes to the platform API (/api/tasks), which is the same whichever engine runs the cases.
import { query, type Transport } from './http';
import type { EngineTask, EngineVariable, HistoricTask, IdentityLink } from './types';

/**
 * Maps values to the typed variables of Flowable's own REST API. The platform API takes plain values, so
 * this is only for code that still calls /process-api directly.
 */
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

export function tasksApi(t: Transport) {
  const list = (params: Record<string, string | boolean | undefined>) => t.get<EngineTask[]>(`/api/tasks${query({ ...params, scoped: t.scoped })}`);

  return {
    /**
     * Tasks in the given queues (unassigned, or picked up by anyone in the queue) plus the ones assigned to
     * the user. No queues means every open task.
     */
    async inbox(candidateGroups: string[], assignee: string | null = t.user): Promise<EngineTask[]> {
      if (candidateGroups.length === 0) return list({});
      const lists = await Promise.all([
        ...candidateGroups.map((group) => list({ candidateGroup: group })),
        // a picked-up task leaves the candidate-group query; the queue still sees it through ignoreAssignee
        ...candidateGroups.map((group) => list({ candidateGroup: group, ignoreAssignee: true }).catch(() => [] as EngineTask[])),
        ...(assignee ? [list({ assignee })] : [])
      ]);
      const seen = new Set<string>();
      return lists
        .flat()
        .filter((task) => (seen.has(task.id) ? false : (seen.add(task.id), true)))
        .sort((a, b) => b.createTime.localeCompare(a.createTime));
    },

    /** Every open task, optionally of one process */
    all: (processDefinitionKey?: string) => list({ processKey: processDefinitionKey }),

    get: (taskId: string) => t.get<EngineTask>(`/api/tasks/${taskId}`),

    /** The case's variables plus the task's own, as a plain object. */
    variables: (taskId: string) => t.get<Record<string, unknown>>(`/api/tasks/${taskId}/variables`),

    /** Candidate groups of a task. */
    async groups(taskId: string): Promise<string[]> {
      const links = await t.get<IdentityLink[]>(`/api/tasks/${taskId}/links`);
      return links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group as string);
    },

    identityLinks: (taskId: string) => t.get<IdentityLink[]>(`/api/tasks/${taskId}/links`),

    complete: (taskId: string, values: Record<string, unknown>) => t.post<void>(`/api/tasks/${taskId}/complete`, definedOnly(values)),

    /** Picks a task up for the current user; the engine refuses (409) when someone else already has it */
    claim: (taskId: string) => t.post<void>(`/api/tasks/${taskId}/claim`),

    unclaim: (taskId: string) => t.post<void>(`/api/tasks/${taskId}/unclaim`),

    update: (taskId: string, changes: { assignee?: string | null; dueDate?: string | null; priority?: number }) => t.put<EngineTask>(`/api/tasks/${taskId}`, changes),

    finished: (processDefinitionKey?: string) => t.get<HistoricTask[]>(`/api/tasks/finished${query({ processKey: processDefinitionKey, scoped: t.scoped })}`)
  };
}

function definedOnly(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export type TasksApi = ReturnType<typeof tasksApi>;
