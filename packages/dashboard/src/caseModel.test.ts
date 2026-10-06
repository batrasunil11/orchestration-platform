import { describe, expect, it } from 'vitest';
import { buildRows, canWork, filterRows, statusFilters, subjectOf, valuesSeen } from './caseModel';
import { configuredStatus, withDefaults } from './config';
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

  it('names a case by the configured subject fields, including a record stored by an autocomplete', () => {
    const rows = buildRows([historic({ variables: [{ name: 'counterparty', type: 'json', value: { value: 'CL-1', label: 'Alpenbank AG' } }, { name: 'legalName', type: 'string', value: 'ignored' }] })], [], [], {}, new Set(), {
      config: { subject: ['counterparty'], statuses: [] }
    });
    expect(rows[0].subject).toBe('Alpenbank AG');
  });

  it('gives a case the configured status of its step or its data, and filters by it', () => {
    const config = withDefaults(
      {
        statuses: [
          { id: 'drafting', label: 'Drafting', when: { steps: ['draftSections'] } },
          { id: 'declined', label: 'Declined', when: { variable: { name: 'decision', equals: 'DECLINE' } } }
        ]
      },
      'creditAssessment'
    );
    const rows = buildRows(
      [historic({ id: 'a' }), historic({ id: 'b', variables: [{ name: 'decision', type: 'string', value: 'DECLINE' }] }), historic({ id: 'c' }), historic({ id: 'd', endTime: '2026-09-22T10:40:00.000Z' })],
      [activity({ processInstanceId: 'a', activityId: 'draftSections', activityName: 'Draft the sections', activityType: 'subProcess' }), activity({ processInstanceId: 'd', activityId: 'draftSections' })],
      [task({ processInstanceId: 'c' })],
      {},
      new Set(),
      { config }
    );
    expect(rows.map((r) => r.statusLabel)).toEqual(['Drafting', 'Declined', 'Waiting on a person', 'Completed']);
    expect(rows[0].configured?.id).toBe('drafting');
    // a finished case keeps the engine's word even if its last step matched
    expect(rows[3].configured).toBeNull();
    expect(filterRows(rows, { processKey: '', status: 'status:drafting', search: '' }).map((r) => r.id)).toEqual(['a']);
    expect(filterRows(rows, { processKey: '', status: 'all', search: 'declined' }).map((r) => r.id)).toEqual(['b']);
    expect(statusFilters(config.statuses).slice(0, 3).map((f) => f.label)).toEqual(['Drafting', 'Declined', 'Open (running)']);
    // steps match by id or by name
    expect(configuredStatus(config.statuses, ['draftSections'], [], {}, false)?.id).toBe('drafting');
    expect(configuredStatus([{ id: 'd', label: 'D', when: { steps: ['Draft the sections'] } }], ['x'], ['Draft the sections'], {}, false)?.id).toBe('d');
    expect(configuredStatus(config.statuses, ['x'], [], {}, false)).toBeNull();
  });

  it('filters by case data and by "mine", and lists the values seen for a field', () => {
    const rows = buildRows(
      [
        historic({ id: 'a', variables: [{ name: 'sector', type: 'string', value: 'SHIPPING' }, { name: 'requestedExposure', type: 'integer', value: 4000000 }] }),
        historic({ id: 'b', variables: [{ name: 'sector', type: 'string', value: 'FINANCIALS' }] }),
        historic({ id: 'c', variables: [{ name: 'sector', type: 'string', value: 'SHIPPING' }] })
      ],
      [],
      [task({ id: 't-a', processInstanceId: 'a', assignee: 'omar' }), task({ id: 't-b', processInstanceId: 'b' }), task({ id: 't-c', processInstanceId: 'c' })],
      { 't-b': ['CREDIT_ANALYST'], 't-c': ['DIRECTOR'] },
      new Set()
    );
    expect(filterRows(rows, { processKey: '', status: 'all', search: '', variables: { sector: 'SHIPPING' } }).map((r) => r.id)).toEqual(['a', 'c']);
    expect(filterRows(rows, { processKey: '', status: 'all', search: '', variables: { requestedExposure: '4000' } }).map((r) => r.id)).toEqual(['a']);
    expect(filterRows(rows, { processKey: '', status: 'all', search: '', variables: { sector: '' } })).toHaveLength(3);
    // mine: assigned to me, or unassigned in one of my queues
    expect(filterRows(rows, { processKey: '', status: 'mine', search: '', viewer: { user: 'omar', groups: ['CREDIT_ANALYST'] } }).map((r) => r.id)).toEqual(['a', 'b']);
    expect(valuesSeen(rows, 'sector')).toEqual(['SHIPPING', 'FINANCIALS']);
    expect(canWork({ user: 'omar', groups: ['CREDIT_ANALYST'] }, ['DIRECTOR'], null)).toBe(false);
    expect(canWork({ user: 'omar', groups: ['CREDIT_ANALYST'] }, ['DIRECTOR'], 'omar')).toBe(true);
    expect(canWork({ user: null, groups: [] }, ['DIRECTOR'], null)).toBe(true);
  });
});
