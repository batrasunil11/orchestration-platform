import { describe, expect, it } from 'vitest';
import { buildRows, filterRows, subjectOf } from './caseModel';
import { type EngineTask, type HistoricActivity, type HistoricCase } from '@orchestration/client';

const historic = (over: Partial<HistoricCase>): HistoricCase => ({
  id: 'case-1',
  businessKey: null,
  processDefinitionId: 'clientOnboarding:3:abc',
  processDefinitionName: 'Corporate Client Onboarding',
  startTime: '2026-09-22T10:00:00.000Z',
  endTime: null,
  durationInMillis: null,
  deleteReason: null,
  superProcessInstanceId: null,
  variables: [{ name: 'legalName', type: 'string', value: 'Zenith Trading SPV' }],
  ...over
});

const task = (over: Partial<EngineTask>): EngineTask => ({
  id: 't1',
  name: 'Senior KYC approval',
  description: null,
  createTime: '2026-09-22T10:05:00.000Z',
  dueDate: null,
  priority: 50,
  formKey: 'senior-review',
  assignee: null,
  processInstanceId: 'case-1',
  processDefinitionId: 'kycReview:1:x',
  taskDefinitionKey: 'seniorReview',
  ...over
});

const activity = (over: Partial<HistoricActivity>): HistoricActivity => ({
  id: 'a1',
  activityId: 'aiReview',
  activityName: 'AI document review',
  activityType: 'serviceTask',
  processInstanceId: 'case-1',
  taskId: null,
  assignee: null,
  startTime: '2026-09-22T10:01:00.000Z',
  endTime: null,
  durationInMillis: null,
  calledProcessInstanceId: null,
  ...over
});

describe('case monitor rows', () => {
  it('derives the status from tasks, open activities and history', () => {
    const now = new Date('2026-09-22T11:00:00.000Z').getTime();
    const person = buildRows([historic({})], [], [task({ dueDate: '2026-09-22T10:30:00.000Z' })], { t1: ['KYC_SENIOR'] }, new Set(), now)[0];
    expect(person.status).toBe('person');
    expect(person.overdue).toBe(true);
    expect(person.queues).toEqual(['KYC_SENIOR']);
    expect(person.subject).toBe('Zenith Trading SPV');

    const system = buildRows([historic({})], [activity({})], [], {}, new Set(), now)[0];
    expect(system.status).toBe('system');
    expect(system.currentSteps).toEqual(['AI document review']);

    expect(buildRows([historic({})], [], [], {}, new Set(['case-1']), now)[0].status).toBe('suspended');
    expect(buildRows([historic({ endTime: '2026-09-22T10:40:00.000Z' })], [], [], {}, new Set(), now)[0].status).toBe('completed');
    expect(buildRows([historic({ endTime: '2026-09-22T10:40:00.000Z', deleteReason: 'duplicate' })], [], [], {}, new Set(), now)[0].status).toBe('cancelled');
  });

  it('hides sub-cases and falls back to the business key or id for the subject', () => {
    const rows = buildRows([historic({}), historic({ id: 'sub', superProcessInstanceId: 'case-1' })], [], [], {}, new Set());
    expect(rows.map((r) => r.id)).toEqual(['case-1']);
    expect(subjectOf({}, 'BK-1', 'abcdefgh-ijkl')).toBe('BK-1');
    expect(subjectOf({}, null, 'abcdefgh-ijkl')).toBe('abcdefgh');
    expect(subjectOf({ tradeId: 'TRD-1' }, null, 'x')).toBe('TRD-1');
  });

  it('filters by process, status and text', () => {
    const now = new Date('2026-09-22T11:00:00.000Z').getTime();
    const rows = buildRows(
      [
        historic({ id: 'a' }),
        historic({ id: 'b', processDefinitionId: 'settlementException:1:x', processDefinitionName: 'Trade Settlement Exceptions', variables: [{ name: 'tradeId', type: 'string', value: 'TRD-9' }] }),
        historic({ id: 'c', endTime: '2026-09-22T10:40:00.000Z' })
      ],
      [],
      [task({ processInstanceId: 'a', dueDate: '2026-09-22T10:30:00.000Z' })],
      {},
      new Set(),
      now
    );
    expect(filterRows(rows, { processKey: 'settlementException', status: 'all', search: '' }).map((r) => r.id)).toEqual(['b']);
    expect(filterRows(rows, { processKey: '', status: 'open', search: '' }).map((r) => r.id)).toEqual(['a', 'b']);
    expect(filterRows(rows, { processKey: '', status: 'overdue', search: '' }).map((r) => r.id)).toEqual(['a']);
    expect(filterRows(rows, { processKey: '', status: 'completed', search: '' }).map((r) => r.id)).toEqual(['c']);
    expect(filterRows(rows, { processKey: '', status: 'all', search: 'trd' }).map((r) => r.id)).toEqual(['b']);
  });
});
