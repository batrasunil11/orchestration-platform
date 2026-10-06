import { describe, expect, it } from 'vitest';
import { keepIfSame, mergeModels, sortModels, statusLabel, type EditorModel } from './editorModels';
import { type ModelVersion } from '@orchestration/client';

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

describe('order of the model list', () => {
  const local = [{ key: 'demo', name: 'Alpha demo', fileName: 'demo.dmn', xml: '<x/>', hint: 'demo' }];

  it('puts the most recently saved or deployed first, demo files nobody deployed last', () => {
    const models = mergeModels('DMN', local, [
      version({ id: 'a', key: 'old', type: 'DMN', name: 'Old table', createdAt: '2026-09-01T00:00:00Z' }),
      version({ id: 'b', key: 'fresh', type: 'DMN', name: 'Fresh table', createdAt: '2026-10-03T12:00:00Z' }),
      version({ id: 'c', key: 'old', type: 'DMN', name: 'Old table', version: 0, status: 'DRAFT', createdAt: '2026-10-04T08:00:00Z' })
    ]);
    expect(models.map((m) => m.key)).toEqual(['old', 'fresh', 'demo']);
  });

  it('keeps a model being created on top, then falls back to the name', () => {
    const sorted = sortModels([
      { name: 'B', status: 'deployed' as const, updatedAt: 5 },
      { name: 'A', status: 'deployed' as const, updatedAt: 5 },
      { name: 'Z new', status: 'new' as const }
    ]);
    expect(sorted.map((m) => m.name)).toEqual(['Z new', 'A', 'B']);
  });
});

describe('keeping the model shown', () => {
  const model = (over: Partial<EditorModel> = {}): EditorModel => ({ key: 'credit', name: 'Credit', type: 'BPMN', fileName: 'credit.bpmn20.xml', status: 'deployed', version: 3, hint: '', updatedAt: 1000, ...over });

  it('keeps the same object when a refresh describes the same model in the same state', () => {
    const shown = model();
    expect(keepIfSame(shown, model())).toBe(shown);
  });

  it('takes the new object when anything that matters changed', () => {
    const shown = model();
    for (const change of [{ version: 4 }, { status: 'draft' as const, draftId: 'd1' }, { name: 'Credit v2' }, { updatedAt: 2000 }, { key: 'other' }]) {
      const next = model(change);
      expect(keepIfSame(shown, next)).toBe(next);
    }
  });
});
