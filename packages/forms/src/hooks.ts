// Loading forms, tasks and start forms through the client, for applications that build their own screens
// around the renderer. Published forms are cached per client; `refresh` re-reads them.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EngineTask, FormDefinition, PlatformClient, StartForm } from '@orchestration/client';
import { useClient } from './provider';

interface FormsCache {
  forms: FormDefinition[];
  loaded: boolean;
  inflight: Promise<FormDefinition[]> | null;
}

const caches = new WeakMap<PlatformClient, FormsCache>();
const cacheOf = (client: PlatformClient, fallback: FormDefinition[]): FormsCache => {
  let cache = caches.get(client);
  if (!cache) {
    cache = { forms: fallback, loaded: false, inflight: null };
    caches.set(client, cache);
  }
  return cache;
};

/** Published forms win over bundled ones with the same key; the rest is sorted by title */
export function mergeForms(bundled: FormDefinition[], published: FormDefinition[]): FormDefinition[] {
  const byKey = new Map(bundled.map((f) => [f.key, f]));
  published.forEach((f) => byKey.set(f.key, f));
  return [...byKey.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * Every form the client can see, published ones first. `fallback` forms (bundled with an application)
 * fill in for keys that were never published and are all there is while the engine is unreachable.
 */
export function loadForms(client: PlatformClient, { force = false, fallback = [] as FormDefinition[] } = {}): Promise<FormDefinition[]> {
  const cache = cacheOf(client, fallback);
  if (cache.loaded && !force) return Promise.resolve(cache.forms);
  if (!cache.inflight) {
    cache.inflight = client.forms
      .list()
      .then((published) => {
        cache.forms = mergeForms(fallback, published);
        cache.loaded = true;
        return cache.forms;
      })
      .catch(() => cache.forms)
      .finally(() => {
        cache.inflight = null;
      });
  }
  return cache.inflight;
}

export function useForms(options: { fallback?: FormDefinition[] } = {}) {
  const client = useClient();
  const fallback = options.fallback;
  const [forms, setForms] = useState<FormDefinition[]>(() => cacheOf(client, fallback ?? []).forms);
  const refresh = useCallback(async () => setForms(await loadForms(client, { force: true, fallback })), [client, fallback]);
  useEffect(() => {
    let cancelled = false;
    loadForms(client, { fallback }).then((f) => !cancelled && setForms(f));
    return () => {
      cancelled = true;
    };
  }, [client, fallback]);
  const byKey = useCallback((key: string | null | undefined) => forms.find((f) => f.key === key), [forms]);
  return { forms, byKey, refresh };
}

/** One form by key: undefined while loading, null when no such form exists */
export function useForm(formKey: string | null | undefined, options: { fallback?: FormDefinition[] } = {}): FormDefinition | null | undefined {
  const { forms, byKey } = useForms(options);
  const client = useClient();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadForms(client, { fallback: options.fallback }).then(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [client, options.fallback]);
  return useMemo(() => {
    if (!formKey) return null;
    const form = byKey(formKey);
    if (form) return form;
    return loaded ? null : undefined;
  }, [formKey, byKey, loaded, forms]);
}

export interface TaskState {
  task: EngineTask | null | undefined;
  /** Process and task variables, the case data the form starts from */
  variables: Record<string, unknown>;
  /** Candidate groups (queues) of the task */
  groups: string[];
  error: string | null;
  refresh: () => Promise<void>;
}

/** A task with its variables and queues; undefined while loading, null when it no longer exists */
export function useTask(taskId: string | null | undefined): TaskState {
  const client = useClient();
  const [task, setTask] = useState<EngineTask | null | undefined>(undefined);
  const [variables, setVariables] = useState<Record<string, unknown>>({});
  const [groups, setGroups] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!taskId) {
      setTask(null);
      return;
    }
    try {
      const [t, vars, g] = await Promise.all([client.tasks.get(taskId), client.tasks.variables(taskId), client.tasks.groups(taskId).catch(() => [] as string[])]);
      setTask(t);
      setVariables(vars);
      setGroups(g);
      setError(null);
    } catch (e) {
      if ((e as { status?: number }).status === 404) setTask(null);
      else setError(e instanceof Error ? e.message : String(e));
    }
  }, [client, taskId]);

  useEffect(() => {
    setTask(undefined);
    void refresh();
  }, [refresh]);

  return { task, variables, groups, error, refresh };
}

/** The processes a person can start (those whose start event names a form) */
export function useStartForms(): { startForms: StartForm[]; error: string | null; refresh: () => Promise<void> } {
  const client = useClient();
  const [startForms, setStartForms] = useState<StartForm[]>([]);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setStartForms(await client.models.startForms());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [client]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { startForms, error, refresh };
}
