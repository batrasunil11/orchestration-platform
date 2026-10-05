// Data sources for form controls: the lookups that exist, a search in one of them, and, for the Data
// sources screen, reading, trying, saving and deleting definitions. Controls never call arbitrary URLs;
// they name a lookup and the engine calls the API with its own credentials.
import { query, type Transport } from './http';
import type { LookupDefinition, LookupEntry, LookupInfo, LookupPreview, LookupQuery } from './types';

export function lookupsApi(t: Transport) {
  let cache: Promise<LookupInfo[]> | null = null;

  return {
    /** The lookups that exist, cached until `force` */
    list(force = false): Promise<LookupInfo[]> {
      if (force) cache = null;
      cache ??= t
        .get<Partial<LookupInfo>[]>('/api/lookups')
        // An older engine answers without parameters, source or kind
        .then((list) => list.map((l) => ({ name: l.name ?? '', label: l.label ?? l.name ?? '', description: l.description ?? '', hierarchical: Boolean(l.hierarchical), parameters: l.parameters ?? [], source: l.source ?? 'config', editable: l.editable ?? false, kind: l.kind ?? 'static' })))
        .catch(() => {
          cache = null;
          return [];
        });
      return cache;
    },

    /** Entries of a lookup matching the query; an unreachable engine answers an empty list */
    search(name: string, q: LookupQuery = {}): Promise<LookupEntry[]> {
      const params: Record<string, string | string[] | number | boolean | undefined> = { q: q.q, parent: q.parent, values: q.values, limit: q.limit, all: q.all ? true : undefined };
      Object.entries(q.params ?? {}).forEach(([k, v]) => (params[`p.${k}`] = v));
      return t.get<LookupEntry[]>(`/api/lookups/${encodeURIComponent(name)}${query(params)}`).catch(() => []);
    },

    definition: (name: string) => t.get<LookupDefinition>(`/api/lookups/${encodeURIComponent(name)}/definition`),

    async save(definition: LookupDefinition): Promise<LookupDefinition> {
      const saved = await t.put<LookupDefinition>(`/api/lookups/${encodeURIComponent(definition.name)}`, definition);
      cache = null;
      return saved;
    },

    async delete(name: string): Promise<void> {
      await t.del(`/api/lookups/${encodeURIComponent(name)}`);
      cache = null;
    },

    preview: (definition: LookupDefinition, q = '', params: Record<string, string> = {}, parent?: string) => t.post<LookupPreview>('/api/lookups/preview', { definition, q, parent, params })
  };
}

export type LookupsApi = ReturnType<typeof lookupsApi>;
