// HTTP connectors defined without code (Data → Connectors) and the catalogue the process editor offers.
import { type Transport } from './http';
import type { AgentInfo, ConnectorInfo, ConnectorPreview, HttpConnectorDefinition } from './types';

export function connectorsApi(t: Transport) {
  return {
    list: () => t.get<HttpConnectorDefinition[]>('/api/connectors'),
    get: (name: string) => t.get<HttpConnectorDefinition>(`/api/connectors/${encodeURIComponent(name)}`),
    preview: (definition: HttpConnectorDefinition, sample: Record<string, unknown>) => t.post<ConnectorPreview>('/api/connectors/preview', { definition, sample }),
    save: (definition: HttpConnectorDefinition) => t.put<{ saved: string }>(`/api/connectors/${encodeURIComponent(definition.name)}`, definition),
    async delete(name: string): Promise<void> {
      try {
        await t.del(`/api/connectors/${encodeURIComponent(name)}`);
      } catch (e) {
        if ((e as { status?: number }).status !== 404) throw e;
      }
    },
    /** Every connector a Connector step can call: Java ones and HTTP ones, with what they read and write */
    catalog: () => t.get<ConnectorInfo[]>('/api/catalog/connectors'),
    /** AI agents (external workers) an AI agent step can hand work to */
    agents: () => t.get<AgentInfo[]>('/api/catalog/agents')
  };
}

export type ConnectorsApi = ReturnType<typeof connectorsApi>;

/** Case data fields a definition reads: every {field} in the URL, headers and body */
export const connectorReads = (def: Pick<HttpConnectorDefinition, 'url' | 'body' | 'headers'>) => [
  ...new Set(
    [...`${def.url ?? ''} ${def.body ?? ''} ${Object.values(def.headers ?? {}).join(' ')}`.matchAll(/\{([A-Za-z_][\w.]*)}/g)]
      .map((m) => m[1])
      .filter((n) => n !== 'self' && !n.startsWith('env:'))
      .map((n) => n.split('.')[0])
  )
];

/** Every dotted path that leads to a scalar in a reply, for the mapping pickers ("[0].sector", "data.total") */
export function replyPaths(reply: unknown, prefix = '', depth = 0): string[] {
  if (depth > 4 || reply === null || reply === undefined) return prefix ? [prefix] : [];
  if (Array.isArray(reply)) return reply.length ? replyPaths(reply[0], `${prefix}[0]`, depth + 1) : [prefix];
  if (typeof reply === 'object') return Object.entries(reply as Record<string, unknown>).flatMap(([k, v]) => replyPaths(v, prefix ? `${prefix}.${k}` : k, depth + 1));
  return [prefix];
}
