// Data sources for form controls (served by the engine service): the lookups that exist, a search in
// one of them, and, for the Data sources screen, reading, trying, saving and deleting definitions.
// Controls never call arbitrary URLs; they name a lookup and the engine calls the API with its own
// credentials.

export interface LookupInfo {
  name: string;
  label: string;
  description: string;
  hierarchical: boolean;
  /** Placeholders of the URL a control must fill from the case, for example ["clientId"] */
  parameters: string[];
  /** built-in, config (application.yml) or saved (the Data sources screen) */
  source: 'built-in' | 'config' | 'saved';
  editable: boolean;
  kind: 'static' | 'rest';
}

export interface LookupValue {
  value: string;
  label?: string | null;
  parent?: string | null;
}

/** A definition as the Data sources screen edits it (see LookupDefinition in the engine) */
export interface LookupDefinition {
  name: string;
  label?: string | null;
  description?: string | null;
  kind: 'static' | 'rest';
  hierarchical?: boolean;
  values?: LookupValue[];
  url?: string | null;
  method?: string | null;
  headers?: Record<string, string>;
  body?: string | null;
  itemsPath?: string | null;
  valueField?: string | null;
  labelField?: string | null;
  parentField?: string | null;
  cacheSeconds?: number | null;
  source?: string;
}

export interface LookupEntry {
  value: string;
  label: string;
  parent: string | null;
  /** The whole record the API returned */
  data: Record<string, unknown>;
}

export interface LookupPreview {
  entries: LookupEntry[];
  count: number;
  raw: string | null;
  keys: string[];
  requestUrl: string | null;
  error: string | null;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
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

let lookupsCache: Promise<LookupInfo[]> | null = null;

/** The lookups that exist, cached until `force` */
export const listLookups = (force = false): Promise<LookupInfo[]> => {
  if (force) lookupsCache = null;
  lookupsCache ??= get<Partial<LookupInfo>[]>('/api/lookups')
    // An older engine answers without parameters, source or kind
    .then((list) => list.map((l) => ({ name: l.name ?? '', label: l.label ?? l.name ?? '', description: l.description ?? '', hierarchical: Boolean(l.hierarchical), parameters: l.parameters ?? [], source: l.source ?? 'config', editable: l.editable ?? false, kind: l.kind ?? 'static' })))
    .catch(() => {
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
  /** Values for the URL's placeholders */
  params?: Record<string, string>;
}

export function searchLookup(name: string, query: LookupQuery = {}): Promise<LookupEntry[]> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.parent) params.set('parent', query.parent);
  query.values?.forEach((v) => params.append('values', v));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.all) params.set('all', 'true');
  Object.entries(query.params ?? {}).forEach(([k, v]) => params.set(`p.${k}`, v));
  const qs = params.toString();
  return get<LookupEntry[]>(`/api/lookups/${encodeURIComponent(name)}${qs ? `?${qs}` : ''}`).catch(() => []);
}

export const getLookupDefinition = (name: string) => get<LookupDefinition>(`/api/lookups/${encodeURIComponent(name)}/definition`);

export async function saveLookup(definition: LookupDefinition): Promise<LookupDefinition> {
  const saved = await send<LookupDefinition>('PUT', `/api/lookups/${encodeURIComponent(definition.name)}`, definition);
  lookupsCache = null;
  return saved;
}

export async function deleteLookup(name: string): Promise<void> {
  await send<void>('DELETE', `/api/lookups/${encodeURIComponent(name)}`);
  lookupsCache = null;
}

export const previewLookup = (definition: LookupDefinition, q = '', params: Record<string, string> = {}, parent?: string) =>
  send<LookupPreview>('POST', '/api/lookups/preview', { definition, q, parent, params });
