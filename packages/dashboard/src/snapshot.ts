// One round of engine calls for a dashboard: cases with their data, what is in progress, the open tasks
// and their queues, the deployed processes. Every block of a template reads from the same snapshot, so a
// page makes one set of calls and refreshes them together.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DashboardConfig, DirectoryUser, EngineTask, HistoricActivity, HistoricCase, HistoricTask, ProcessDefinition } from '@orchestration/client';
import { useClient } from '@orchestration/forms';
import { buildRows, type CaseRow } from './caseModel';
import { withDefaults } from './config';

export interface Snapshot {
  rows: CaseRow[];
  tasks: EngineTask[];
  /** Candidate groups of every open task */
  taskGroups: Record<string, string[]>;
  finishedTasks: HistoricTask[];
  definitions: ProcessDefinition[];
  people: DirectoryUser[];
  at: number;
}

interface Raw {
  cases: HistoricCase[];
  open: HistoricActivity[];
  tasks: EngineTask[];
  taskGroups: Record<string, string[]>;
  suspended: Set<string>;
  finishedTasks: HistoricTask[];
  definitions: ProcessDefinition[];
  people: DirectoryUser[];
  at: number;
}

export interface SnapshotState {
  snapshot: Snapshot | null;
  config: DashboardConfig;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export interface SnapshotOptions {
  /** Refresh period in ms; 0 = only on demand (default 15 s) */
  every?: number;
  /** Settings to use instead of the published ones */
  config?: Partial<DashboardConfig> | null;
  /** Whether to load the finished tasks too (the SLA tile and cycle times need them) */
  history?: boolean;
}

/** The snapshot of a process (or of every process when none is given), refreshed on a timer */
export function useProcessSnapshot(processKey: string | undefined, options: SnapshotOptions = {}): SnapshotState {
  const client = useClient();
  const { every = 15000, history = true } = options;
  const [raw, setRaw] = useState<Raw | null>(null);
  const [published, setPublished] = useState<Partial<DashboardConfig> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const given = options.config;
  const config = useMemo(() => withDefaults(given ?? published, processKey ?? ''), [given, published, processKey]);

  // The published settings, once per process
  useEffect(() => {
    if (given || !processKey) {
      setPublished(null);
      return;
    }
    let cancelled = false;
    client.dashboards
      .get(processKey)
      .then((c) => !cancelled && setPublished(c))
      .catch(() => !cancelled && setPublished(null));
    return () => {
      cancelled = true;
    };
  }, [client, processKey, given]);

  const refresh = useCallback(async () => {
    try {
      const [cases, open, tasks, running, definitions, finishedTasks, directory] = await Promise.all([
        client.cases.list(processKey),
        client.cases.openActivities(processKey),
        client.tasks.all(processKey),
        client.cases.running(processKey),
        client.cases.definitions(),
        history ? client.tasks.finished(processKey) : Promise.resolve([] as HistoricTask[]),
        client.directory.load()
      ]);
      const taskGroups = Object.fromEntries(await Promise.all(tasks.map(async (t) => [t.id, await client.tasks.groups(t.id).catch(() => [] as string[])] as const)));
      const suspended = new Set(running.filter((p) => p.suspended).map((p) => p.id));
      setRaw({ cases, open, tasks, taskGroups, suspended, finishedTasks, definitions, people: directory.users, at: Date.now() });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client, processKey, history]);

  useEffect(() => {
    setLoading(true);
    void refresh();
    if (!every) return;
    const timer = setInterval(() => void refresh(), every);
    return () => clearInterval(timer);
  }, [refresh, every]);

  // Rows are derived, so settings that arrive after the data (subject fields, configured statuses) apply at once
  const snapshot = useMemo<Snapshot | null>(
    () => (raw ? { rows: buildRows(raw.cases, raw.open, raw.tasks, raw.taskGroups, raw.suspended, { now: raw.at, config }), tasks: raw.tasks, taskGroups: raw.taskGroups, finishedTasks: raw.finishedTasks, definitions: raw.definitions, people: raw.people, at: raw.at } : null),
    [raw, config]
  );

  return { snapshot, config, loading, error, refresh };
}

/** Process names for a selector: the deployed definitions plus whatever the cases mention */
export function processOptions(snapshot: Snapshot | null): { key: string; name: string }[] {
  const byKey = new Map<string, string>();
  snapshot?.definitions.forEach((d) => byKey.set(d.key, d.name ?? d.key));
  snapshot?.rows.forEach((r) => byKey.has(r.key) || byKey.set(r.key, r.processName));
  return [...byKey.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The name of a person for an id, from the directory */
export const personName = (people: DirectoryUser[], id: string | null | undefined) => (id ? (people.find((u) => u.id === id)?.name ?? id) : '');
