import { describe, expect, it } from 'vitest';
import type { EngineTask, HistoricCase, HistoricTask } from '@orchestration/client';
import { buildRows } from './caseModel';
import type { Snapshot } from './snapshot';
import { byQueue, byStatus, byStep, cycleTimes, slaByTask, statsOf, throughput } from './stats';

const NOW = new Date('2026-10-05T12:00:00.000Z').getTime();
const c = (id: string, over: Partial<HistoricCase> = {}): HistoricCase => ({ id, businessKey: null, processDefinitionId: 'p:1:x', processDefinitionName: 'P', startTime: '2026-10-05T09:00:00.000Z', endTime: null, durationInMillis: null, deleteReason: null, superProcessInstanceId: null, variables: [], ...over });
const t = (id: string, caseId: string, over: Partial<EngineTask> = {}): EngineTask => ({ id, name: 'Review', description: null, createTime: '2026-10-05T09:05:00.000Z', dueDate: null, priority: 50, formKey: null, assignee: null, processInstanceId: caseId, processDefinitionId: 'p:1:x', taskDefinitionKey: 'review', ...over });

describe('dashboard statistics', () => {
  const cases = [c('a'), c('b'), c('c', { endTime: '2026-10-05T10:00:00.000Z', durationInMillis: 3600000 }), c('d', { endTime: '2026-10-04T10:00:00.000Z', deleteReason: 'dup', startTime: '2026-10-04T09:30:00.000Z', durationInMillis: 1800000 })];
  const tasks = [t('t1', 'a', { dueDate: '2026-10-05T11:00:00.000Z' }), t('t2', 'b', { assignee: 'omar', name: 'Approve' })];
  const groups = { t1: ['CREDIT_ANALYST'], t2: ['DIRECTOR'] };
  const finishedTasks: HistoricTask[] = [
    { id: 'f1', name: 'Review', startTime: '2026-10-05T09:00:00.000Z', endTime: '2026-10-05T09:30:00.000Z', dueDate: '2026-10-05T10:00:00.000Z', durationInMillis: 1800000, processDefinitionId: 'p:1:x' },
    { id: 'f2', name: 'Review', startTime: '2026-10-05T09:00:00.000Z', endTime: '2026-10-05T11:00:00.000Z', dueDate: '2026-10-05T10:00:00.000Z', durationInMillis: 7200000, processDefinitionId: 'p:1:x' },
    { id: 'f3', name: 'Approve', startTime: '2026-10-05T09:00:00.000Z', endTime: '2026-10-05T09:10:00.000Z', dueDate: null, durationInMillis: 600000, processDefinitionId: 'p:1:x' }
  ];
  const rows = buildRows(cases, [{ id: 'x', activityId: 'review', activityName: 'Review', activityType: 'userTask', processInstanceId: 'a', taskId: 't1', assignee: null, startTime: '2026-10-05T09:05:00.000Z', endTime: null, durationInMillis: null, calledProcessInstanceId: null }], tasks, groups, new Set(), NOW);
  const snapshot: Snapshot = { rows, tasks, taskGroups: groups, finishedTasks, definitions: [], people: [], at: NOW };

  it('counts open, overdue, completed, cycle time and the SLA rate', () => {
    const s = statsOf(snapshot, NOW);
    expect(s.open).toBe(2);
    expect(s.waitingOnPeople).toBe(2);
    expect(s.tasks).toBe(2);
    expect(s.overdueTasks).toBe(1);
    expect(s.completed).toBe(1);
    expect(s.cancelled).toBe(1);
    expect(s.avgCycleMs).toBe((3600000 + 1800000) / 2);
    // two finished tasks had a due date, one was late
    expect(s.slaRate).toBe(50);
  });

  it('breaks the work down by queue, step, status and person', () => {
    expect(byQueue(snapshot)).toEqual([
      { label: 'Credit Analyst', value: 1 },
      { label: 'Director', value: 1 }
    ]);
    expect(byStep(rows)).toEqual([
      { label: 'Review', value: 1 },
      { label: '(between steps)', value: 1 }
    ]);
    expect(byStatus(rows)).toEqual([{ label: 'Waiting on a person', value: 2 }]);
    expect(byStatus(rows, true).map((b) => b.label)).toEqual(['Waiting on a person', 'Completed', 'Cancelled']);
  });

  it('gives a day series and cycle-time buckets', () => {
    const series = throughput(rows, 3, NOW);
    expect(series.map((p) => p.day)).toEqual(['2026-10-03', '2026-10-04', '2026-10-05']);
    expect(series[2]).toEqual({ day: '2026-10-05', started: 3, finished: 1 });
    expect(series[1]).toEqual({ day: '2026-10-04', started: 1, finished: 1 });
    const buckets = cycleTimes(rows);
    expect(buckets.find((b) => b.label === '10–60 min')?.value).toBe(1);
    expect(buckets.find((b) => b.label === '1–8 h')?.value).toBe(1);
    expect(slaByTask(finishedTasks)).toEqual([{ label: 'Review', onTime: 1, late: 1 }]);
  });
});
