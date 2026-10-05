// Loads everything the variable catalogue needs (deployed processes and rules tables from the registry
// with the bundled demo models as fallback, published forms, connectors and agents) and builds it once;
// the observed variables of a process come from the engine's history on request.
import { useEffect, useState } from 'react';
import { listAgents, listConnectors } from '../../api/catalog';
import { latestSource, listModels } from '../../api/models';
import { ALL_DECISIONS, ALL_PROCESSES, type FormDefinition } from '../../usecases/catalog';
import { loadForms } from '../formsStore';
import { buildCatalog, type CatalogInputs, type CatalogProblem, type ProcessCatalog } from './variableCatalog';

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

async function loadInputs(): Promise<CatalogInputs & { forms: FormDefinition[] }> {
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
  return { processes, forms, decisions, connectors, agents };
}

async function load() {
  const inputs = await loadInputs();
  return { catalogs: await buildCatalog(inputs), forms: inputs.forms };
}

let recentInputs: { at: number; inputs: ReturnType<typeof loadInputs> } | null = null;

/**
 * The catalogue of a process as it is being edited (its XML, not the deployed version), with the other
 * deployed processes, forms, tables, connectors and agents around it. The registry is read at most every
 * 15 seconds, since this runs while the person edits; a table deployed a minute ago is still known.
 */
export async function catalogForXml(xml: string): Promise<ProcessCatalog | null> {
  const key = /<(?:\w+:)?process\b[^>]*\bid="([^"]+)"/.exec(xml)?.[1];
  if (!key) return null;
  if (!recentInputs || Date.now() - recentInputs.at > 15000) recentInputs = { at: Date.now(), inputs: loadInputs() };
  const inputs = await recentInputs.inputs;
  const others = inputs.processes.filter((p) => p.key !== key);
  const catalogs = await buildCatalog({ ...inputs, processes: [...others, { key, name: key, xml }] });
  return catalogs.get(key) ?? null;
}

/** Steps whose table or list needs data nothing earlier provides, for the Check list */
export async function rulesInputProblems(xml: string): Promise<CatalogProblem[]> {
  return (await catalogForXml(xml))?.problems ?? [];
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
