import { type DecisionTestCase, type ModelVersion } from '@orchestration/client';
// What the editors can open: models from the registry (drafts and deployed versions) merged with the
// demo files that ship with the UI. Pure so it is unit-tested.

export type ModelStatus = 'draft' | 'deployed' | 'file' | 'new';

export type EditorModelType = 'BPMN' | 'DMN' | 'FORM';

export interface EditorModel {
  key: string;
  name: string;
  type: EditorModelType;
  fileName: string;
  /** draft: a saved draft exists; deployed: only deployed versions; file: only the bundled demo file; new: not saved anywhere yet */
  status: ModelStatus;
  /** Highest deployed version, 0 when never deployed */
  version: number;
  draftId?: string;
  /** Bundled starting file, when the model ships with the UI */
  xml?: string;
  tests?: DecisionTestCase[];
  hint: string;
  /** Latest save or deployment in the registry (ms since epoch); 0 for a bundled file nobody has deployed */
  updatedAt?: number;
}

interface LocalModel {
  key: string;
  name: string;
  fileName: string;
  xml: string;
  tests?: DecisionTestCase[];
  hint: string;
}

export function mergeModels(type: EditorModelType, local: LocalModel[], registry: ModelVersion[]): EditorModel[] {
  const byKey = new Map<string, EditorModel>();
  local.forEach((m) => byKey.set(m.key, { ...m, type, status: 'file', version: 0 }));
  registry
    .filter((m) => m.type === type)
    .forEach((m) => {
      const current = byKey.get(m.key) ?? { key: m.key, name: m.name, type, fileName: m.fileName, status: 'deployed' as ModelStatus, version: 0, hint: 'Created in the platform.' };
      const updatedAt = Math.max(current.updatedAt ?? 0, Date.parse(m.createdAt) || 0);
      if (m.status === 'DRAFT') {
        byKey.set(m.key, { ...current, name: m.name || current.name, fileName: m.fileName, status: 'draft', draftId: m.id, updatedAt });
      } else {
        const version = Math.max(current.version, m.version);
        byKey.set(m.key, {
          ...current,
          name: version === m.version ? m.name || current.name : current.name,
          fileName: version === m.version ? m.fileName : current.fileName,
          status: current.status === 'draft' ? 'draft' : 'deployed',
          version,
          updatedAt
        });
      }
    });
  return sortModels([...byKey.values()]);
}

/** Most recently saved or deployed first (a model that is only being created sits on top), then by name */
export function sortModels<T extends { name: string; status: ModelStatus; updatedAt?: number }>(models: T[]): T[] {
  const recency = (m: T) => (m.status === 'new' ? Number.MAX_SAFE_INTEGER : (m.updatedAt ?? 0));
  return [...models].sort((a, b) => recency(b) - recency(a) || a.name.localeCompare(b.name));
}

export const statusLabel = (m: EditorModel): string => {
  switch (m.status) {
    case 'draft':
      return m.version ? `Draft (deployed version ${m.version} exists)` : 'Draft, never deployed';
    case 'deployed':
      return `Deployed version ${m.version}`;
    case 'new':
      return 'Not saved yet';
    default:
      return 'Demo file, not deployed yet';
  }
};

/** The previous object when the next one describes the same model in the same state (same key, status, version, draft, name, save time) */
export function keepIfSame<T extends { key: string; status: ModelStatus; version: number; draftId?: string; name: string; updatedAt?: number }>(prev: T, next: T): T {
  return prev.key === next.key && prev.status === next.status && prev.version === next.version && prev.draftId === next.draftId && prev.name === next.name && prev.updatedAt === next.updatedAt ? prev : next;
}
