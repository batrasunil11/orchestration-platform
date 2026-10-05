// Turns the registry's flat list of versions into one entry per model, for the Models page. Pure, tested.
import type { ModelVersion } from '@orchestration/client';

export type ModelFilter = 'ALL' | 'BPMN' | 'DMN' | 'FORM' | 'DASHBOARD';

/** One model: its deployed versions newest first, and its draft if there is one */
export interface ModelGroup {
  type: ModelVersion['type'];
  key: string;
  name: string;
  latest: ModelVersion | null;
  draft: ModelVersion | null;
  versions: ModelVersion[];
  /** When anything of it was last saved */
  updatedAt: string;
}

export function groupModels(models: ModelVersion[]): ModelGroup[] {
  const groups = new Map<string, ModelGroup>();
  for (const m of models) {
    const id = `${m.type}:${m.key}`;
    const g = groups.get(id) ?? { type: m.type, key: m.key, name: m.name || m.key, latest: null, draft: null, versions: [], updatedAt: m.createdAt };
    if (m.status === 'DRAFT') g.draft = m;
    else {
      g.versions.push(m);
      if (!g.latest || m.version > g.latest.version) {
        g.latest = m;
        g.name = m.name || g.name;
      }
    }
    if (m.createdAt > g.updatedAt) g.updatedAt = m.createdAt;
    groups.set(id, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, versions: [...g.versions].sort((a, b) => b.version - a.version) }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function filterGroups(groups: ModelGroup[], filter: ModelFilter, search: string): ModelGroup[] {
  const text = search.trim().toLowerCase();
  return groups.filter((g) => (filter === 'ALL' || g.type === filter) && (!text || g.name.toLowerCase().includes(text) || g.key.toLowerCase().includes(text)));
}
