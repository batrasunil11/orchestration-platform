// Thin client over the Flowable REST APIs (proxied by Vite in development)

export interface EngineTask {
  id: string;
  name: string;
  description: string | null;
  createTime: string;
  dueDate: string | null;
  priority: number;
  formKey: string | null;
  assignee: string | null;
  processInstanceId: string;
  processDefinitionId: string;
  taskDefinitionKey: string;
}

export interface EngineVariable {
  name: string;
  type: string;
  value: unknown;
  scope?: string;
}

export interface ProcessInstance {
  id: string;
  processDefinitionId: string;
  processDefinitionName: string | null;
  businessKey: string | null;
  startTime: string;
  ended: boolean;
  suspended: boolean;
}

export interface HistoricProcessInstance {
  id: string;
  processDefinitionId: string;
  processDefinitionName: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
}

export interface HistoricTask {
  id: string;
  name: string;
  startTime: string;
  endTime: string | null;
  dueDate: string | null;
  durationInMillis: number | null;
  processDefinitionId: string;
}

interface Page<T> {
  data: T[];
  total: number;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText} for ${path}`);
  }
  return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).message ?? message;
    } catch {
      // keep status text
    }
    throw new Error(message);
  }
  // Flowable answers some actions (e.g. task completion) with 200 and an empty body
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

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

export const startProcess = (processDefinitionKey: string, values: Record<string, unknown>) =>
  post<ProcessInstance>('/process-api/runtime/process-instances', {
    processDefinitionKey,
    variables: toVariables(values)
  });

export async function listTasks(candidateGroups: string[]): Promise<EngineTask[]> {
  if (candidateGroups.length === 0) {
    return (await get<Page<EngineTask>>('/process-api/runtime/tasks?size=200&sort=createTime&order=desc')).data;
  }
  const pages = await Promise.all(
    candidateGroups.map((group) =>
      get<Page<EngineTask>>(
        `/process-api/runtime/tasks?candidateGroup=${encodeURIComponent(group)}&size=200&sort=createTime&order=desc`
      )
    )
  );
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p.data)
    .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
    .sort((a, b) => b.createTime.localeCompare(a.createTime));
}

/** Local and process-scope variables of a task, as a plain object. */
export async function taskVariables(taskId: string): Promise<Record<string, unknown>> {
  const variables = await get<EngineVariable[]>(`/process-api/runtime/tasks/${taskId}/variables`);
  return Object.fromEntries(variables.map((v) => [v.name, v.value]));
}

/** Candidate groups of a task (from its identity links). */
export async function taskGroups(taskId: string): Promise<string[]> {
  const links = await get<{ type: string; group: string | null }[]>(`/process-api/runtime/tasks/${taskId}/identitylinks`);
  return links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group as string);
}

export const completeTask = (taskId: string, values: Record<string, unknown>) =>
  post<void>(`/process-api/runtime/tasks/${taskId}`, { action: 'complete', variables: toVariables(values) });

export const listProcessInstances = () =>
  get<Page<ProcessInstance>>('/process-api/runtime/process-instances?size=500&sort=startTime&order=desc').then((p) => p.data);

export const listFinishedProcesses = () =>
  get<Page<HistoricProcessInstance>>(
    '/process-api/history/historic-process-instances?finished=true&size=500&sort=endTime&order=desc'
  ).then((p) => p.data);

export const listFinishedTasks = () =>
  get<Page<HistoricTask>>('/process-api/history/historic-task-instances?finished=true&size=500&sort=endTime&order=desc').then(
    (p) => p.data
  );
