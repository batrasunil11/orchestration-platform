// Loads everything the variable catalogue needs (deployed processes and rules tables from the registry
// with the bundled demo models as fallback, published forms, connectors and agents) and builds it once;
// the observed variables of a process come from the engine's history on request.
import { useEffect, useState } from 'react';
import { listAgents, listConnectors } from '../../api/catalog';
import { latestSource, listModels } from '../../api/models';
import { ALL_DECISIONS, ALL_PROCESSES, type FormDefinition } from '../../usecases/catalog';
import { loadForms } from '../formsStore';
import { buildCatalog, type ProcessCatalog } from './variableCatalog';

export interface ObservedVariable {
  name: string;
  type: string;
  seenIn: number;
  cases: number;
  sample: unknown;
  lastSeen: string | null;
}

export interface CatalogState {
  catalogs: Map<string, ProcessCatalog>;
  forms: FormDefinition[];
  loading: boolean;
}

let cached: Promise<{ catalogs: Map<string, ProcessCatalog>; forms: FormDefinition[] }> | null = null;

async function load() {
  const [connectors, agents, models, forms] = await Promise.all([listConnectors().catch(() => []), listAgents().catch(() => []), listModels().catch(() => []), loadForms(true)]);
  const deployed = (type: 'BPMN' | 'DMN') => [...new Set(models.filter((m) => m.type === type && m.status !== 'DRAFT').map((m) => m.key))];
  const sources = async (type: 'BPMN' | 'DMN', bundled: { key: string; name: string; xml: string }[]) => {
    const byKey = new Map(bundled.map((b) => [b.key, { key: b.key, name: b.name, xml: b.xml }]));
    await Promise.all(
      deployed(type).map(async (key) => {
        const xml = await latestSource(type, key).catch(() => null);
        if (xml) byKey.set(key, { key, name: models.find((m) => m.key === key && m.type === type)?.name ?? byKey.get(key)?.name ?? key, xml });
      })
    );
    return [...byKey.values()];
  };
  const [processes, decisions] = await Promise.all([sources('BPMN', ALL_PROCESSES), sources('DMN', ALL_DECISIONS)]);
  const catalogs = await buildCatalog({ processes, forms, decisions, connectors, agents });
  return { catalogs, forms };
}

/** The catalogue of every process; rebuilt when `refreshToken` changes (for example after publishing) */
export function useVariableCatalog(refreshToken = 0): CatalogState {
  const [state, setState] = useState<CatalogState>({ catalogs: new Map(), forms: [], loading: true });
  useEffect(() => {
    let cancelled = false;
    if (refreshToken > 0) cached = null;
    cached ??= load();
    cached
      .then((result) => !cancelled && setState({ ...result, loading: false }))
      .catch(() => !cancelled && setState((s) => ({ ...s, loading: false })));
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);
  return state;
}

export async function fetchObserved(processKey: string): Promise<ObservedVariable[]> {
  const res = await fetch(`/api/processes/${encodeURIComponent(processKey)}/variables`);
  if (!res.ok) return [];
  return res.json();
}

export function useObserved(processKey: string | null): ObservedVariable[] {
  const [observed, setObserved] = useState<ObservedVariable[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!processKey) {
      setObserved([]);
      return;
    }
    fetchObserved(processKey)
      .then((list) => !cancelled && setObserved(list))
      .catch(() => !cancelled && setObserved([]));
    return () => {
      cancelled = true;
    };
  }, [processKey]);
  return observed;
}
