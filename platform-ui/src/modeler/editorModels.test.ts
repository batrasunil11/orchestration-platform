import { describe, expect, it } from 'vitest';
import type { ModelVersion } from '../api/models';
import { mergeModels, statusLabel } from './editorModels';

const version = (over: Partial<ModelVersion>): ModelVersion => ({
  id: 'id',
  key: 'k',
  type: 'BPMN',
  name: 'Name',
  version: 1,
  fileName: 'k.bpmn20.xml',
  deploymentId: 'd',
  status: 'DEPLOYED',
  author: null,
  createdAt: '2026-09-22T00:00:00Z',
  ...over
});

describe('editor model list', () => {
  const local = [{ key: 'creditApproval', name: 'Credit Approval Routing', fileName: 'credit-approval.bpmn20.xml', xml: '<x/>', hint: 'demo' }];

  it('shows demo files, deployed versions and drafts with the right status', () => {
    const models = mergeModels('BPMN', local, [
      version({ id: 'v1', key: 'creditApproval', name: 'Credit Approval Routing', version: 1 }),
      version({ id: 'v2', key: 'creditApproval', name: 'Credit Approval Routing (renamed)', version: 2 }),
      version({ id: 'n1', key: 'newProcess', name: 'New Process', version: 1, fileName: 'newProcess.bpmn20.xml' }),
      version({ id: 'd1', key: 'newProcess', name: 'New Process', version: 0, status: 'DRAFT' }),
      version({ id: 'd2', key: 'onlyDraft', name: 'Only a draft', version: 0, status: 'DRAFT' }),
      version({ id: 'x', key: 'someTable', type: 'DMN', name: 'ignored: other type' })
    ]);
    const byKey = Object.fromEntries(models.map((m) => [m.key, m]));
    expect(Object.keys(byKey).sort()).toEqual(['creditApproval', 'newProcess', 'onlyDraft']);
    expect(byKey.creditApproval).toMatchObject({ status: 'deployed', version: 2, name: 'Credit Approval Routing (renamed)', xml: '<x/>' });
    expect(byKey.newProcess).toMatchObject({ status: 'draft', version: 1, draftId: 'd1' });
    expect(byKey.onlyDraft).toMatchObject({ status: 'draft', version: 0, draftId: 'd2' });
    expect(statusLabel(byKey.creditApproval)).toBe('Deployed version 2');
    expect(statusLabel(byKey.newProcess)).toBe('Draft (deployed version 1 exists)');
    expect(statusLabel(byKey.onlyDraft)).toBe('Draft, never deployed');
  });

  it('keeps demo files that were never deployed', () => {
    const [m] = mergeModels('BPMN', local, []);
    expect(m.status).toBe('file');
    expect(statusLabel(m)).toBe('Demo file, not deployed yet');
  });
});
