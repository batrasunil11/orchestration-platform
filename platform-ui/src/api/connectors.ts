// HTTP connectors defined without code (Data → Connectors): a process step calls an API with case data and
// copies parts of the reply into case data. The engine makes the call; see HttpConnectorService.
export interface HttpConnectorDefinition {
  name: string;
  label: string;
  description?: string;
  method: string;
  /** Template: {field} is case data (URL-encoded), {self} this engine, {env:NAME} a secret */
  url: string;
  headers: Record<string, string>;
  body?: string;
  /** case data field <- dotted path into the reply ("", "." = the whole reply, "[0].name" indexes arrays) */
  writes: Record<string, string>;
  timeoutSeconds?: number;
  /** fail: raise CONNECTOR_FAILED (a model can catch it); skip: write nothing and go on */
  onError: 'fail' | 'skip';
  source?: 'config' | 'saved';
}

export interface ConnectorPreview {
  url: string;
  reply: unknown;
  writes: Record<string, unknown>;
  error?: string;
}

const json = async <T>(res: Response): Promise<T> => {
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = ((await res.json()) as { message?: string }).message ?? message;
    } catch {
      // keep the status text
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
};

export const listHttpConnectors = () => fetch('/api/connectors').then((r) => json<HttpConnectorDefinition[]>(r));
export const getHttpConnector = (name: string) => fetch(`/api/connectors/${encodeURIComponent(name)}`).then((r) => json<HttpConnectorDefinition>(r));
export const previewHttpConnector = (definition: HttpConnectorDefinition, sample: Record<string, unknown>) =>
  fetch('/api/connectors/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ definition, sample }) }).then((r) => json<ConnectorPreview>(r));
export const saveHttpConnector = (definition: HttpConnectorDefinition) =>
  fetch(`/api/connectors/${encodeURIComponent(definition.name)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(definition) }).then((r) => json<{ saved: string }>(r));
export const deleteHttpConnector = async (name: string) => {
  const res = await fetch(`/api/connectors/${encodeURIComponent(name)}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`${res.status} ${res.statusText}`);
};

/** Case data fields a definition reads: every {field} in the URL, headers and body */
export const connectorReads = (def: Pick<HttpConnectorDefinition, 'url' | 'body' | 'headers'>) => [
  ...new Set([...`${def.url ?? ''} ${def.body ?? ''} ${Object.values(def.headers ?? {}).join(' ')}`.matchAll(/\{([A-Za-z_][\w.]*)}/g)].map((m) => m[1]).filter((n) => n !== 'self' && !n.startsWith('env:')).map((n) => n.split('.')[0]))
];

/** Every dotted path that leads to a scalar in a reply, for the mapping pickers ("[0].sector", "data.total") */
export function replyPaths(reply: unknown, prefix = '', depth = 0): string[] {
  if (depth > 4 || reply === null || reply === undefined) return prefix ? [prefix] : [];
  if (Array.isArray(reply)) return reply.length ? replyPaths(reply[0], `${prefix}[0]`, depth + 1) : [prefix];
  if (typeof reply === 'object') return Object.entries(reply as Record<string, unknown>).flatMap(([k, v]) => replyPaths(v, prefix ? `${prefix}.${k}` : k, depth + 1));
  return [prefix];
}
