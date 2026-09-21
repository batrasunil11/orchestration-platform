import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from './flowable-moddle.json';

const xml = readFileSync(
  resolve(__dirname, '../../../usecases/credit-approval-routing/bpmn/credit-approval.bpmn20.xml'),
  'utf8'
);

describe('flowable moddle extension', () => {
  it('reads Flowable attributes as typed properties and writes them back unchanged', async () => {
    const moddle = new BpmnModdle({ flowable: flowableModdle });
    const { rootElement, warnings } = await moddle.fromXML(xml);
    expect(warnings).toEqual([]);

    const process = rootElement.rootElements[0];
    const byId = (id: string) => process.flowElements.find((e: { id: string }) => e.id === id);

    const approve = byId('approve');
    expect(approve.get('flowable:candidateGroups')).toBe('${approverLevel}');

    const decide = byId('determineAuthority');
    expect(decide.get('flowable:type')).toBe('dmn');
    const field = decide.extensionElements.values[0];
    expect(field.$type).toBe('flowable:Field');
    expect(field.name).toBe('decisionTableReferenceKey');
    expect(field.string.body).toBe('approvalAuthority');

    const { xml: out } = await moddle.toXML(rootElement, { format: true });
    expect(out).toContain('flowable:candidateGroups="${approverLevel}"');
    expect(out).toContain('flowable:type="dmn"');
    expect(out).toContain('<flowable:field name="decisionTableReferenceKey">');
    expect(out).toContain('approvalAuthority');
  });
});
