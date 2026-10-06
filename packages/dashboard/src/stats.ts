// Numbers and series for the tiles and charts, from a snapshot. Pure, so they are unit-tested.
import { groupLabel, type HistoricTask } from '@orchestration/client';
import type { CaseRow } from './caseModel';
import type { Snapshot } from './snapshot';

export interface Stats {
  open: number;
  waitingOnPeople: number;
  tasks: number;
  overdueTasks: number;
  completed: number;
  cancelled: number;
  /** Average cycle time of finished cases, ms */
  avgCycleMs: number | null;
  /** Finished tasks completed before their due date, as a percentage; null when none had a due date */
  slaRate: number | null;
  finishedTasks: number;
}

export function statsOf(snapshot: Snapshot, now = Date.now()): Stats {
  const open = snapshot.rows.filter((r) => !r.ended);
  const finished = snapshot.rows.filter((r) => r.ended);
  const durations = finished.map((r) => r.durationMs ?? 0).filter((d) => d > 0);
  const withDue = snapshot.finishedTasks.filter((t) => t.dueDate && t.endTime);
  const late = withDue.filter((t) => new Date(t.endTime as string) > new Date(t.dueDate as string)).length;
  return {
    open: open.length,
    waitingOnPeople: open.filter((r) => r.status === 'person').length,
    tasks: snapshot.tasks.length,
    overdueTasks: snapshot.tasks.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now).length,
    completed: finished.filter((r) => r.status === 'completed').length,
    cancelled: finished.filter((r) => r.status === 'cancelled').length,
    avgCycleMs: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    slaRate: withDue.length ? Math.round(((withDue.length - late) / withDue.length) * 100) : null,
    finishedTasks: snapshot.finishedTasks.length
  };
}

export interface Bar {
  label: string;
  value: number;
}

/** Open tasks per queue */
export function byQueue(snapshot: Snapshot): Bar[] {
  const counts = new Map<string, number>();
  snapshot.tasks.forEach((t) => (snapshot.taskGroups[t.id] ?? ['(no queue)']).forEach((g) => counts.set(g, (counts.get(g) ?? 0) + 1)));
  return [...counts.entries()].map(([g, n]) => ({ label: g === '(no queue)' ? g : groupLabel(g), value: n })).sort((a, b) => b.value - a.value);
}

/** Open cases per current step */
export function byStep(rows: CaseRow[]): Bar[] {
  const counts = new Map<string, number>();
  rows.filter((r) => !r.ended).forEach((r) => (r.currentSteps.length ? r.currentSteps : ['(between steps)']).forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1)));
  return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** Cases per status label (configured or engine), open ones only unless `all` */
export function byStatus(rows: CaseRow[], all = false): Bar[] {
  const counts = new Map<string, number>();
  rows.filter((r) => all || !r.ended).forEach((r) => counts.set(r.statusLabel, (counts.get(r.statusLabel) ?? 0) + 1));
  return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** Cases per value of a case data field (an outcome such as decision), finished and open */
export function byField(rows: CaseRow[], field: string): Bar[] {
  const counts = new Map<string, number>();
  rows.forEach((r) => {
    const v = r.variables[field];
    if (v === undefined || v === null || v === '') return;
    const label = typeof v === 'object' ? String((v as Record<string, unknown>).label ?? JSON.stringify(v)) : String(v);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });
  return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** Cases per person holding a task (and the queue backlog nobody holds) */
export function byPerson(snapshot: Snapshot, name: (id: string) => string): Bar[] {
  const counts = new Map<string, number>();
  snapshot.tasks.forEach((t) => {
    const key = t.assignee ? name(t.assignee) : '(in a queue)';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

export interface DayPoint {
  day: string;
  started: number;
  finished: number;
}

const dayOf = (iso: string) => iso.slice(0, 10);

/** Cases started and finished per day over the last `days` days */
export function throughput(rows: CaseRow[], days = 14, now = Date.now()): DayPoint[] {
  const points = new Map<string, DayPoint>();
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(now - i * 86400000).toISOString().slice(0, 10);
    points.set(day, { day, started: 0, finished: 0 });
  }
  rows.forEach((r) => {
    const s = points.get(dayOf(r.started));
    if (s) s.started++;
    if (r.ended) {
      const f = points.get(dayOf(r.ended));
      if (f) f.finished++;
    }
  });
  return [...points.values()];
}

/** Cycle time of finished cases, bucketed */
export function cycleTimes(rows: CaseRow[]): Bar[] {
  const buckets: [string, number][] = [
    ['< 1 min', 60000],
    ['1–10 min', 600000],
    ['10–60 min', 3600000],
    ['1–8 h', 8 * 3600000],
    ['8–24 h', 86400000],
    ['1–3 d', 3 * 86400000],
    ['> 3 d', Infinity]
  ];
  const counts = buckets.map(([label]) => ({ label, value: 0 }));
  rows
    .filter((r) => r.ended && r.durationMs !== null)
    .forEach((r) => {
      const i = buckets.findIndex(([, max]) => (r.durationMs as number) < max);
      counts[i === -1 ? counts.length - 1 : i].value++;
    });
  return counts;
}

/** Finished tasks on time vs late, per task name */
export function slaByTask(finishedTasks: HistoricTask[]): { label: string; onTime: number; late: number }[] {
  const map = new Map<string, { label: string; onTime: number; late: number }>();
  finishedTasks
    .filter((t) => t.dueDate && t.endTime)
    .forEach((t) => {
      const entry = map.get(t.name) ?? { label: t.name, onTime: 0, late: 0 };
      if (new Date(t.endTime as string) > new Date(t.dueDate as string)) entry.late++;
      else entry.onTime++;
      map.set(t.name, entry);
    });
  return [...map.values()].sort((a, b) => b.onTime + b.late - (a.onTime + a.late));
}
