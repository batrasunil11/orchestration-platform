import { describe, expect, it } from 'vitest';
import type { ModelVersion } from '@orchestration/client';
import { filterGroups, groupModels } from './modelGroups';

const v = (type: ModelVersion['type'], key: string, version: number, createdAt: string, status = 'DEPLOYED', name = key): ModelVersion => ({
  id: `${type}-${key}-${version}-${status}`,
  key,
  type,
  name,
  version,
  fileName: `${key}.x`,
  deploymentId: 'd',
  status,
  author: null,
  createdAt
});

describe('model groups', () => {
  it('makes one entry per model, versions newest first, with the draft and the latest name', () => {
    const groups = groupModels([
      v('BPMN', 'credit', 1, '2026-01-01T10:00:00Z', 'DEPLOYED', 'Credit v1'),
      v('BPMN', 'credit', 3, '2026-01-03T10:00:00Z', 'DEPLOYED', 'Credit v3'),
      v('BPMN', 'credit', 2, '2026-01-02T10:00:00Z', 'DEPLOYED', 'Credit v2'),
      v('BPMN', 'credit', 0, '2026-01-04T10:00:00Z', 'DRAFT', 'Credit draft'),
      v('DMN', 'band', 1, '2026-01-02T12:00:00Z'),
      v('FORM', 'band', 1, '2026-01-01T00:00:00Z')
    ]);
    expect(groups.map((g) => `${g.type}:${g.key}`)).toEqual(['BPMN:credit', 'DMN:band', 'FORM:band']);
    const credit = groups[0];
    expect(credit.versions.map((x) => x.version)).toEqual([3, 2, 1]);
    expect(credit.latest?.version).toBe(3);
    expect(credit.name).toBe('Credit v3');
    expect(credit.draft?.status).toBe('DRAFT');
    expect(credit.updatedAt).toBe('2026-01-04T10:00:00Z');
    // a form and a rules table may share a key: different models
    expect(groups.filter((g) => g.key === 'band')).toHaveLength(2);
  });

  it('filters by type and by text on the name or the key', () => {
    const groups = groupModels([v('BPMN', 'creditApproval', 1, '2026-01-01T00:00:00Z', 'DEPLOYED', 'Credit Approval'), v('DMN', 'approvalAuthority', 1, '2026-01-02T00:00:00Z', 'DEPLOYED', 'Approval Authority'), v('FORM', 'ca-review', 1, '2026-01-03T00:00:00Z', 'DEPLOYED', 'Assessment review')]);
    expect(filterGroups(groups, 'DMN', '').map((g) => g.key)).toEqual(['approvalAuthority']);
    expect(filterGroups(groups, 'ALL', 'approval').map((g) => g.key)).toEqual(['approvalAuthority', 'creditApproval']);
    expect(filterGroups(groups, 'ALL', 'ca-rev').map((g) => g.key)).toEqual(['ca-review']);
    expect(filterGroups(groups, 'DASHBOARD', '')).toEqual([]);
  });
});
