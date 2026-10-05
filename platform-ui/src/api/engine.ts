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

/** The persona using the screens, sent as X-User so the engine knows who started a case or picked a task up */
let currentUser: string | null = null;
export const setCurrentUser = (user: string | null) => {
  currentUser = user;
};
export const getCurrentUser = () => currentUser;
const userHeaders = (): Record<string, string> => (currentUser ? { 'X-User': currentUser } : {});

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...userHeaders() },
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

/** Starts a case as the current persona (the engine records the initiator) */
export const startProcess = (processDefinitionKey: string, values: Record<string, unknown>) =>
  post<ProcessInstance>('/api/cases/start', { processKey: processDefinitionKey, variables: values });

/** Picks a task up for the current persona; the engine refuses (409) when someone else already has it */
export async function claimTask(taskId: string): Promise<void> {
  const res = await fetch(`/api/cases/tasks/${taskId}/claim`, { method: 'POST', headers: userHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `${res.status} ${res.statusText}`);
  }
}

export async function unclaimTask(taskId: string): Promise<void> {
  const res = await fetch(`/api/cases/tasks/${taskId}/unclaim`, { method: 'POST', headers: userHeaders() });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
}

/** Tasks in the persona's queues (unassigned, or picked up by anyone in the queue) plus the ones assigned to them */
export async function listTasks(candidateGroups: string[], assignee: string | null = currentUser): Promise<EngineTask[]> {
  if (candidateGroups.length === 0) {
    return (await get<Page<EngineTask>>('/process-api/runtime/tasks?size=200&sort=createTime&order=desc')).data;
  }
  const pages = await Promise.all([
    ...candidateGroups.map((group) => get<Page<EngineTask>>(`/process-api/runtime/tasks?candidateGroup=${encodeURIComponent(group)}&size=200&sort=createTime&order=desc`)),
    // a picked-up task leaves the candidate-group query; the queue still sees it through candidateOrAssigned
    ...candidateGroups.map((group) => get<Page<EngineTask>>(`/process-api/runtime/tasks?candidateGroup=${encodeURIComponent(group)}&ignoreAssignee=true&size=200&sort=createTime&order=desc`).catch(() => ({ data: [], total: 0 }))),
    ...(assignee ? [get<Page<EngineTask>>(`/process-api/runtime/tasks?assignee=${encodeURIComponent(assignee)}&size=200&sort=createTime&order=desc`)] : [])
  ]);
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

/* ------------------------- case monitor ------------------------- */

async function put<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).message ?? message;
    } catch {
      // keep status text
    }
    throw new Error(message);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

async function del(path: string): Promise<void> {
  const res = await fetch(path, { method: 'DELETE' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
}

/** A case (process instance) from history: running or finished, with its variables */
export interface HistoricCase {
  id: string;
  businessKey: string | null;
  processDefinitionId: string;
  processDefinitionName: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
  deleteReason: string | null;
  superProcessInstanceId: string | null;
  variables: EngineVariable[];
}

export interface HistoricActivity {
  id: string;
  activityId: string;
  activityName: string | null;
  activityType: string;
  processInstanceId: string;
  taskId: string | null;
  assignee: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
  calledProcessInstanceId: string | null;
}

export interface ProcessDefinition {
  id: string;
  key: string;
  name: string | null;
  version: number;
}

/** Every case, newest first, with variables included in the same call */
export const listCases = () =>
  post<Page<HistoricCase>>('/process-api/query/historic-process-instances', {
    includeProcessVariables: true,
    size: 500,
    sort: 'startTime',
    order: 'desc'
  }).then((p) => p.data);

/** Every activity currently in progress across all cases (one call, used for the "current step" column) */
export const listOpenActivities = () =>
  post<Page<HistoricActivity>>('/process-api/query/historic-activity-instances', { finished: false, size: 1000 }).then((p) => p.data);

export const caseActivities = (processInstanceId: string) =>
  get<Page<HistoricActivity>>(
    `/process-api/history/historic-activity-instances?processInstanceId=${processInstanceId}&size=500&sort=startTime&order=asc`
  ).then((p) => p.data);

export const listDefinitions = () =>
  get<Page<ProcessDefinition>>('/process-api/repository/process-definitions?latest=true&size=100&sort=name').then((p) => p.data);

/** The BPMN XML of the exact version a case runs on */
export async function definitionXml(processDefinitionId: string): Promise<string> {
  const res = await fetch(`/process-api/repository/process-definitions/${processDefinitionId}/resourcedata`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.text();
}

export const updateTask = (taskId: string, changes: { assignee?: string | null; dueDate?: string | null; priority?: number }) =>
  put<EngineTask>(`/process-api/runtime/tasks/${taskId}`, changes);

export const suspendCase = (processInstanceId: string, suspend: boolean) =>
  put<ProcessInstance>(`/process-api/runtime/process-instances/${processInstanceId}`, { action: suspend ? 'suspend' : 'activate' });

/** Messages a case is waiting for (its message events) */
export const caseMessages = (processInstanceId: string) => get<{ name: string; activityId: string }[]>(`/api/cases/${processInstanceId}/messages`);

/** Delivers a message to a case: the matching event fires */
export const sendCaseMessage = (processInstanceId: string, name: string) => post<{ delivered: number }>(`/api/cases/${processInstanceId}/messages/${encodeURIComponent(name)}`, {});

export const cancelCase = (processInstanceId: string, reason: string) =>
  del(`/process-api/runtime/process-instances/${processInstanceId}?deleteReason=${encodeURIComponent(reason)}`);

/** Moves a running case from its current step(s) to another step of the same process */
export const moveCase = (processInstanceId: string, fromActivityIds: string[], toActivityId: string) =>
  post<void>(`/process-api/runtime/process-instances/${processInstanceId}/change-state`, {
    cancelActivityIds: fromActivityIds,
    startActivityIds: [toActivityId]
  });
