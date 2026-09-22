import { describe, expect, it } from 'vitest';
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from './flowable-moddle.json';
import { decisionTemplate, inspectModel, isValidKey, processTemplate, toKey } from './templates';
import { validateDefinitions } from './validate';

const moddle = new BpmnModdle({ flowable: flowableModdle });

describe('new-model templates', () => {
  it('derives keys from names', () => {
    expect(toKey('Limit breach escalation')).toBe('limitBreachEscalation');
    expect(toKey('  Trade  approval (FX) ')).toBe('tradeApprovalFx');
    expect(toKey('2nd line review')).toBe('p2ndLineReview');
    expect(toKey('')).toBe('');
    expect(isValidKey('creditApproval')).toBe(true);
    expect(isValidKey('credit approval')).toBe(false);
  });

  it('produces BPMN the editor and the engine can read, with only the expected gaps', async () => {
    for (const template of ['blank', 'human', 'rules'] as const) {
      const xml = processTemplate(template, 'myProcess', 'My "Process" & co');
      const { rootElement, warnings } = await moddle.fromXML(xml);
      expect(warnings, template).toEqual([]);
      const process = rootElement.rootElements[0];
      expect(process.id).toBe('myProcess');
      expect(process.name).toBe('My "Process" & co');
      expect(rootElement.diagrams.length).toBe(1);
      // Every flow element has a diagram element
      const drawn = new Set(rootElement.diagrams[0].plane.planeElement.map((d: { bpmnElement: { id: string } }) => d.bpmnElement.id));
      process.flowElements.forEach((e: { id: string }) => expect(drawn.has(e.id), `${template}: ${e.id} is drawn`).toBe(true));
      const problems = validateDefinitions(rootElement, {
        decisionKeys: new Set(),
        processKeys: new Set(),
        connectorNames: new Set(),
        agentTopics: new Set(),
        formKeys: new Set()
      });
      // Only "choose the form / queue / table" problems, nothing structural
      problems.forEach((p) => expect(p.message, template).toMatch(/choose|otherwise|name/));
    }
    expect(inspectModel(processTemplate('rules', 'k', 'N'))).toEqual({ type: 'BPMN', key: 'k', name: 'N' });
  });

  it('produces a DMN table with one input, one output and one rule', () => {
    const xml = decisionTemplate('limitBand', 'Limit band');
    expect(xml).toContain('<decision id="limitBand" name="Limit band">');
    expect(xml).toContain('hitPolicy="FIRST"');
    expect((xml.match(/<rule /g) ?? []).length).toBe(1);
    expect(inspectModel(xml)).toEqual({ type: 'DMN', key: 'limitBand', name: 'Limit band' });
  });

  it('recognises imported files and rejects others', () => {
    expect(inspectModel('<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="a" name="A" isExecutable="false"/><process id="b" name="B"/></definitions>')).toEqual({ type: 'BPMN', key: 'b', name: 'B' });
    expect(inspectModel('<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"><bpmn:process id="p1" /></bpmn:definitions>')).toEqual({ type: 'BPMN', key: 'p1', name: '' });
    expect(inspectModel('<html></html>')).toBeNull();
    expect(inspectModel('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"></definitions>')).toBeNull();
  });
});
