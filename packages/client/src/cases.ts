// Cases (process instances): starting, listing for the monitor, history, and the supervisor's actions.
import { query, type Transport } from './http';
import type { EngineVariable, HistoricActivity, HistoricCase, HistoricProcessInstance, Page, ProcessDefinition, ProcessInstance } from './types';

export function casesApi(t: Transport) {
  return {
    /** Starts a case as the current user, in the current project; the engine records the initiator */
    start: (processKey: string, values: Record<string, unknown>) => t.post<ProcessInstance>('/api/cases/start', { processKey, variables: values }),

    running: (processDefinitionKey?: string) =>
      t.get<Page<ProcessInstance>>(`/process-api/runtime/process-instances${query({ size: 500, sort: 'startTime', order: 'desc', processDefinitionKey, tenantId: t.tenant })}`).then((p) => p.data),

    finished: (processDefinitionKey?: string) =>
      t.get<Page<HistoricProcessInstance>>(`/process-api/history/historic-process-instances${query({ finished: true, size: 500, sort: 'endTime', order: 'desc', processDefinitionKey, tenantId: t.tenant })}`).then((p) => p.data),

    /** Every case, newest first, with variables included in the same call */
    list: (processDefinitionKey?: string, size = 500) =>
      t.post<Page<HistoricCase>>('/process-api/query/historic-process-instances', {
        includeProcessVariables: true,
        size,
        sort: 'startTime',
        order: 'desc',
        ...(processDefinitionKey ? { processDefinitionKey } : {}),
        ...(t.tenant ? { tenantId: t.tenant } : {})
      }).then((p) => p.data),

    get: (processInstanceId: string) =>
      t.post<Page<HistoricCase>>('/process-api/query/historic-process-instances', { processInstanceId, includeProcessVariables: true }).then((p) => p.data[0] ?? null),

    /** Every activity currently in progress across all cases (one call, used for the "current step" column) */
    openActivities: (processDefinitionKey?: string) =>
      t.post<Page<HistoricActivity>>('/process-api/query/historic-activity-instances', { finished: false, size: 1000, ...(processDefinitionKey ? { processDefinitionKey } : {}), ...(t.tenant ? { tenantId: t.tenant } : {}) }).then((p) => p.data),

    activities: (processInstanceId: string) =>
      t.get<Page<HistoricActivity>>(`/process-api/history/historic-activity-instances${query({ processInstanceId, size: 500, sort: 'startTime', order: 'asc' })}`).then((p) => p.data),

    variables: async (processInstanceId: string): Promise<Record<string, unknown>> => {
      const variables = await t.get<EngineVariable[]>(`/process-api/runtime/process-instances/${processInstanceId}/variables`);
      return Object.fromEntries(variables.map((v) => [v.name, v.value]));
    },

    /** Latest version of every deployed process (of the project when cases are scoped) */
    definitions: () => t.get<Page<ProcessDefinition>>(`/process-api/repository/process-definitions${query({ latest: true, size: 100, sort: 'name', tenantId: t.tenant })}`).then((p) => p.data),

    /** The BPMN XML of the exact version a case runs on */
    definitionXml: (processDefinitionId: string) => t.text(`/process-api/repository/process-definitions/${processDefinitionId}/resourcedata`),

    suspend: (processInstanceId: string, suspend: boolean) => t.put<ProcessInstance>(`/process-api/runtime/process-instances/${processInstanceId}`, { action: suspend ? 'suspend' : 'activate' }),

    cancel: (processInstanceId: string, reason: string) => t.del(`/process-api/runtime/process-instances/${processInstanceId}${query({ deleteReason: reason })}`),

    /** Removes a finished case from history (tests and demos clean up with it) */
    deleteHistory: (processInstanceId: string) => t.del(`/process-api/history/historic-process-instances/${processInstanceId}`),

    /** Moves a running case from its current step(s) to another step of the same process */
    move: (processInstanceId: string, fromActivityIds: string[], toActivityId: string) =>
      t.post<void>(`/process-api/runtime/process-instances/${processInstanceId}/change-state`, { cancelActivityIds: fromActivityIds, startActivityIds: [toActivityId] }),

    /** Messages a case is waiting for (its message events) */
    messages: (processInstanceId: string) => t.get<{ name: string; activityId: string }[]>(`/api/cases/${processInstanceId}/messages`),

    /** Delivers a message to a case: the matching event fires */
    sendMessage: (processInstanceId: string, name: string) => t.post<{ delivered: number }>(`/api/cases/${processInstanceId}/messages/${encodeURIComponent(name)}`)
  };
}

export type CasesApi = ReturnType<typeof casesApi>;
