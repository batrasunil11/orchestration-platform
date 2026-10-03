// Reference data for form controls (served by the engine service): the lookups that exist and a
// search in one of them. Controls never call arbitrary URLs; they name a lookup.

export interface LookupInfo {
  name: string;
  label: string;
  description: string;
  hierarchical: boolean;
}

export interface LookupEntry {
  value: string;
  label: string;
  parent: string | null;
  data: Record<string, unknown>;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

let lookupsCache: Promise<LookupInfo[]> | null = null;

export const listLookups = (): Promise<LookupInfo[]> => {
  lookupsCache ??= get<LookupInfo[]>('/api/lookups').catch(() => {
    lookupsCache = null;
    return [];
  });
  return lookupsCache;
};

export interface LookupQuery {
  q?: string;
  parent?: string;
  values?: string[];
  limit?: number;
  /** Every entry of a hierarchy at once */
  all?: boolean;
}

export function searchLookup(name: string, query: LookupQuery = {}): Promise<LookupEntry[]> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.parent) params.set('parent', query.parent);
  query.values?.forEach((v) => params.append('values', v));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.all) params.set('all', 'true');
  const qs = params.toString();
  return get<LookupEntry[]>(`/api/lookups/${encodeURIComponent(name)}${qs ? `?${qs}` : ''}`).catch(() => []);
}
