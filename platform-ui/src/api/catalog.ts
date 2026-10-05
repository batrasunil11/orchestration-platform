// What the process editor can offer in its drop-downs (served by the engine service)

export interface ConnectorInfo {
  name: string;
  label: string;
  reads: string[];
  writes: string[];
  /** java: a class provided by developers (called by bean name); http: defined under Data → Connectors */
  kind?: 'java' | 'http';
}

export interface AgentInfo {
  topic: string;
  label: string;
  description: string;
  reads: string[];
  writes: string[];
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText} for ${path}`);
  }
  return res.json();
}

export const listConnectors = () => get<ConnectorInfo[]>('/api/catalog/connectors');
export const listAgents = () => get<AgentInfo[]>('/api/catalog/agents');
