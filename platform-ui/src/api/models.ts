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
  type: 'BPMN' | 'DMN' | 'CMMN';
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
