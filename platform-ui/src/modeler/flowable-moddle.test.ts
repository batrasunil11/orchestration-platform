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
    expect(field.string).toBe('approvalAuthority');

    const { xml: out } = await moddle.toXML(rootElement, { format: true });
    expect(out).toContain('flowable:candidateGroups="${approverLevel}"');
    expect(out).toContain('flowable:type="dmn"');
    expect(out).toContain('<flowable:field name="decisionTableReferenceKey">');
    // The engine reads exactly <flowable:string>; any other element name silently loses the table key
    expect(out).toMatch(/<flowable:string>(<!\[CDATA\[)?approvalAuthority(\]\]>)?<\/flowable:string>/);
    expect(out).not.toContain('fieldString');
  });

  it('writes a rules-table field created from scratch the way the engine reads it', async () => {
    const moddle = new BpmnModdle({ flowable: flowableModdle });
    const { rootElement } = await moddle.fromXML(xml);
    const process = rootElement.rootElements[0];
    const task = process.flowElements.find((e: { id: string }) => e.id === 'determineAuthority');
    task.extensionElements.values = [moddle.create('flowable:Field', { name: 'decisionTableReferenceKey', string: 'kycRiskRating' })];
    const { xml: out } = await moddle.toXML(rootElement, { format: true });
    expect(out).toMatch(/<flowable:field name="decisionTableReferenceKey">\s*<flowable:string>kycRiskRating<\/flowable:string>/);
  });

  it('types agent topics and call activity mappings', async () => {
    const moddle = new BpmnModdle({ flowable: flowableModdle });
    const kyc = await moddle.fromXML(
      readFileSync(resolve(__dirname, '../../../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml'), 'utf8')
    );
    const aiReview = kyc.rootElement.rootElements[0].flowElements.find((e: { id: string }) => e.id === 'aiReview');
    expect(aiReview.get('flowable:topic')).toBe('ai-document-review');

    const onboarding = await moddle.fromXML(
      readFileSync(resolve(__dirname, '../../../usecases/client-onboarding/bpmn/client-onboarding.bpmn20.xml'), 'utf8')
    );
    expect(onboarding.warnings).toEqual([]);
    const call = onboarding.rootElement.rootElements[0].flowElements.find((e: { id: string }) => e.id === 'kyc');
    const outs = call.extensionElements.values.filter((v: { $type: string }) => v.$type === 'flowable:Out');
    expect(outs.length).toBe(11);
    expect(outs[0].source).toBe('riskRating');
    const { xml: out } = await moddle.toXML(onboarding.rootElement, { format: true });
    expect(out).toContain('<flowable:out source="riskRating" target="riskRating" />');
  });
});
