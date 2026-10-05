// The platform's model registry: deploying, drafts, versions, sources, start forms; forms are published
// through formsApi.
import { type Transport } from './http';
import type { CellChange, DecisionTestCase, DecisionTestResult, ModelType, ModelVersion, ObservedVariable, StartForm, WorkingCopy } from './types';

export function modelsApi(t: Transport) {
  return {
    list: () => t.get<ModelVersion[]>('/api/models'),

    get: (id: string) => t.get<ModelVersion>(`/api/models/${id}`),

    deployDecision: (fileName: string, xml: string) => t.post<{ model: ModelVersion; changes: CellChange[] }>('/api/models/decisions', { fileName, xml }),

    validateDecision: (fileName: string, xml: string) => t.post<{ decisionKey: string; changes: CellChange[] }>('/api/models/decisions/validate', { fileName, xml }),

    testDecision: (xml: string, cases: DecisionTestCase[]) => t.post<DecisionTestResult[]>('/api/models/decisions/test', { xml, cases }),

    deployProcess: (fileName: string, xml: string) => t.post<ModelVersion>('/api/models/processes', { fileName, xml }),

    /** What an editor should open: the draft if there is one, otherwise the latest deployed file; null if neither exists. */
    async workingCopy(type: ModelType, key: string): Promise<WorkingCopy | null> {
      const copy = await t.get<{ status: string; version: number; xml: string | null }>(`/api/models/${type}/${encodeURIComponent(key)}/working-copy`);
      return copy.status === 'NONE' || !copy.xml ? null : (copy as WorkingCopy);
    },

    /** Saves a BPMN or DMN file as a draft; the kind, key and name are read from the file itself. */
    saveDraft: (xml: string, fileName?: string) => t.post<ModelVersion>('/api/models/drafts', { fileName, xml }),

    deleteDraft: (id: string) => t.del(`/api/models/drafts/${id}`),

    /** Deletes a model with all its versions and its draft; a process with running cases is refused unless cascade */
    delete: (type: ModelType, key: string, cascade = false) => t.del(`/api/models/${type}/${encodeURIComponent(key)}${cascade ? '?cascade=true' : ''}`),

    startForms: () => t.get<StartForm[]>('/api/models/start-forms'),

    /** URL of a version's source file (for download links) */
    sourceUrl: (id: string) => t.url(`/api/models/${id}/source`),

    source: (id: string) => t.text(`/api/models/${id}/source`),

    /** The author's last deployed file for a model, or null if it has never been deployed. */
    async latestSource(type: ModelType, key: string): Promise<string | null> {
      try {
        return await t.text(`/api/models/${type}/${encodeURIComponent(key)}/latest-source`);
      } catch (e) {
        if ((e as { status?: number }).status === 404) return null;
        throw e;
      }
    },

    /** Variables seen in recent cases of a process, with samples */
    observedVariables: (processKey: string, cases = 25) => t.get<ObservedVariable[]>(`/api/processes/${encodeURIComponent(processKey)}/variables?cases=${cases}`)
  };
}

export type ModelsApi = ReturnType<typeof modelsApi>;
