// Cases (process instances): starting, listing for the monitor, history, and the supervisor's actions.
// Every call goes to the platform API (/api/cases), which is the same whichever engine runs the cases.
import { query, type Transport } from './http';
import type { EngineInfo, HistoricActivity, HistoricCase, HistoricProcessInstance, ProcessDefinition, ProcessInstance } from './types';

export function casesApi(t: Transport) {
  return {
    /** Which engine runs the cases and which actions it has (suspend, move, ...) */
    engine: () => t.get<EngineInfo>('/api/engine'),

    /** Starts a case as the current user, in the current project; the engine records the initiator */
    start: (processKey: string, values: Record<string, unknown>) => t.post<ProcessInstance>('/api/cases/start', { processKey, variables: values }),

    running: (processDefinitionKey?: string) => t.get<ProcessInstance[]>(`/api/cases/running${query({ processKey: processDefinitionKey, scoped: t.scoped })}`),

    finished: (processDefinitionKey?: string) => t.get<HistoricProcessInstance[]>(`/api/cases${query({ finished: true, processKey: processDefinitionKey, scoped: t.scoped })}`),

    /** Every case, newest first, with variables included in the same call */
    list: (processDefinitionKey?: string, size = 500) => t.get<HistoricCase[]>(`/api/cases${query({ processKey: processDefinitionKey, size, scoped: t.scoped })}`),

    get: (processInstanceId: string) => t.optional<HistoricCase>(`/api/cases/${processInstanceId}`),

    /** Every activity currently in progress across all cases (one call, used for the "current step" column) */
    openActivities: (processDefinitionKey?: string) => t.get<HistoricActivity[]>(`/api/cases/open-activities${query({ processKey: processDefinitionKey, scoped: t.scoped })}`),

    activities: (processInstanceId: string) => t.get<HistoricActivity[]>(`/api/cases/${processInstanceId}/activities`),

    variables: (processInstanceId: string) => t.get<Record<string, unknown>>(`/api/cases/${processInstanceId}/variables`),

    /** Latest version of every deployed process (of the project when cases are scoped) */
    definitions: () => t.get<ProcessDefinition[]>(`/api/cases/definitions${query({ scoped: t.scoped })}`),

    /** The BPMN XML of the exact version a case runs on */
    definitionXml: (processDefinitionId: string) => t.text(`/api/cases/definitions/${encodeURIComponent(processDefinitionId)}/xml`),

    suspend: (processInstanceId: string, suspend: boolean) => t.post<void>(`/api/cases/${processInstanceId}/${suspend ? 'suspend' : 'resume'}`),

    cancel: (processInstanceId: string, reason: string) => t.post<void>(`/api/cases/${processInstanceId}/cancel`, { reason }),

    /** Removes a finished case from history (tests and demos clean up with it) */
    deleteHistory: (processInstanceId: string) => t.del(`/api/cases/${processInstanceId}`),

    /** Moves a running case from its current step(s) to another step of the same process */
    move: (processInstanceId: string, fromActivityIds: string[], toActivityId: string) => t.post<void>(`/api/cases/${processInstanceId}/move`, { from: fromActivityIds, to: toActivityId }),

    /** Messages a case is waiting for (its message events) */
    messages: (processInstanceId: string) => t.get<{ name: string; activityId: string }[]>(`/api/cases/${processInstanceId}/messages`),

    /** Delivers a message to a case: the matching event fires */
    sendMessage: (processInstanceId: string, name: string) => t.post<{ delivered: number }>(`/api/cases/${processInstanceId}/messages/${encodeURIComponent(name)}`)
  };
}

export type CasesApi = ReturnType<typeof casesApi>;
