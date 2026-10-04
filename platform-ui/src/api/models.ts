// Client for the platform's model API (/api/models): validation, testing and deployment of models

export interface CellChange {
  decisionId: string;
  rule: number;
  column: string;
  from: string;
  to: string;
}

export interface CellError {
  decisionId: string;
  rule: number;
  column: string;
  cell: string;
  reason: string;
}

export interface ModelVersion {
  id: string;
  key: string;
  type: 'BPMN' | 'DMN' | 'CMMN' | 'FORM';
  name: string;
  version: number;
  fileName: string;
  deploymentId: string;
  status: string;
  author: string | null;
  createdAt: string;
}

export interface DecisionTestCase {
  name: string;
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
}

export interface DecisionTestResult {
  name: string;
  passed: boolean;
  actual: Record<string, unknown>;
  error: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly errors: CellError[] = []
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    let errors: CellError[] = [];
    try {
      const payload = await res.json();
      message = payload.message ?? message;
      errors = payload.errors ?? [];
    } catch {
      // not JSON, keep the status text
    }
    throw new ApiError(message, errors);
  }
  return res.json();
}

export const deployDecision = (fileName: string, xml: string) =>
  post<{ model: ModelVersion; changes: CellChange[] }>('/api/models/decisions', { fileName, xml });

export const testDecision = (xml: string, cases: DecisionTestCase[]) =>
  post<DecisionTestResult[]>('/api/models/decisions/test', { xml, cases });

export const deployProcess = (fileName: string, xml: string) =>
  post<ModelVersion>('/api/models/processes', { fileName, xml });

export async function listModels(): Promise<ModelVersion[]> {
  const res = await fetch('/api/models');
  if (!res.ok) {
    throw new ApiError(`${res.status} ${res.statusText}`);
  }
  return res.json();
}

export interface WorkingCopy {
  status: 'DRAFT' | 'DEPLOYED';
  version: number;
  xml: string;
}

/** What an editor should open: the draft if there is one, otherwise the latest deployed file; null if neither exists. */
export async function workingCopy(type: ModelVersion['type'], key: string): Promise<WorkingCopy | null> {
  const res = await fetch(`/api/models/${type}/${encodeURIComponent(key)}/working-copy`);
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText}`);
  const copy = (await res.json()) as { status: string; version: number; xml: string | null };
  return copy.status === 'NONE' || !copy.xml ? null : (copy as WorkingCopy);
}

/** Saves a BPMN or DMN file as a draft; the kind, key and name are read from the file itself. */
export const saveDraft = (xml: string, fileName?: string) => post<ModelVersion>('/api/models/drafts', { fileName, xml });

export async function deleteDraft(id: string): Promise<void> {
  const res = await fetch(`/api/models/drafts/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText}`);
}

/** Deletes a model with all its versions and its draft; a process with running cases is refused */
export async function deleteModel(type: ModelVersion['type'], key: string): Promise<void> {
  const res = await fetch(`/api/models/${type}/${encodeURIComponent(key)}`, { method: 'DELETE' });
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  throw new ApiError(body?.message ?? `${res.status} ${res.statusText}`);
}

export interface StartForm {
  processKey: string;
  processName: string | null;
  formKey: string;
}

export async function listStartForms(): Promise<StartForm[]> {
  const res = await fetch('/api/models/start-forms');
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText}`);
  return res.json();
}

export const sourceUrl = (id: string) => `/api/models/${id}/source`;

/** The author's last deployed file for a model, or null if it has never been deployed. */
export async function latestSource(type: ModelVersion['type'], key: string): Promise<string | null> {
  const res = await fetch(`/api/models/${type}/${encodeURIComponent(key)}/latest-source`);
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new ApiError(`${res.status} ${res.statusText}`);
  }
  return res.text();
}
