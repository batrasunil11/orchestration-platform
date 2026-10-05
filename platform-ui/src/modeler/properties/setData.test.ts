import { describe, expect, it } from 'vitest';
import { describeSetData, formatSetData, parseSetData, setDataReads } from './setData';

describe('set case data kinds', () => {
  const cases: [string, ReturnType<typeof parseSetData>][] = [
    ["${execution.setVariable('kycDecision', 'APPROVE')}", { name: 'kycDecision', kind: 'value', value: 'APPROVE' }],
    ["${execution.setVariable('docConfidence', 0.0)}", { name: 'docConfidence', kind: 'value', value: '0.0' }],
    ["${execution.setVariable('kycDecision', seniorDecision)}", { name: 'kycDecision', kind: 'copy', value: 'seniorDecision' }],
    ["${execution.setVariable('caseReference', 'ONB-'.concat(execution.getProcessInstanceId().substring(0, 8).toUpperCase()))}", { name: 'caseReference', kind: 'reference', prefix: 'ONB-' }],
    ["${execution.setVariable('receivedOn', dates.today())}", { name: 'receivedOn', kind: 'today' }],
    ["${execution.setVariable('subject', text.fill('Credit {{requestedAmount}} for {{counterparty.label}}', execution))}", { name: 'subject', kind: 'join', template: 'Credit {{requestedAmount}} for {{counterparty.label}}' }],
    ["${execution.setVariable('notes', lists.append(execution.getVariable('notes'), decisionComments))}", { name: 'notes', kind: 'append', value: 'decisionComments' }],
    ["${execution.setVariable('notes', lists.append(execution.getVariable('notes'), 'Escalated'))}", { name: 'notes', kind: 'append', value: "'Escalated'" }]
  ];

  it('reads every kind back from its expression and writes the same expression again', () => {
    cases.forEach(([expression, expected]) => {
      const parsed = parseSetData(expression);
      expect(parsed, expression).toEqual(expected);
      expect(formatSetData(parsed!), expression).toBe(expression);
    });
  });

  it('keeps anything else as a raw expression', () => {
    const odd = "${execution.setVariable('x', 'ONB-'.concat(y))}";
    expect(parseSetData(odd)).toEqual({ name: 'x', kind: 'expression', raw: odd });
    expect(parseSetData('${someBean.run()}')).toEqual({ name: '', kind: 'expression', raw: '${someBean.run()}' });
    expect(parseSetData('')).toBeNull();
  });

  it('describes a step and knows what it reads', () => {
    expect(describeSetData({ name: 'caseReference', kind: 'reference', prefix: 'CR-' })).toBe('Gives caseReference a reference like CR-3F2A9C1B');
    expect(setDataReads({ name: 'subject', kind: 'join', template: 'Credit {{requestedAmount}} for {{counterparty.label}}' })).toEqual(['requestedAmount', 'counterparty']);
    expect(setDataReads({ name: 'notes', kind: 'append', value: 'decisionComments' })).toEqual(['notes', 'decisionComments']);
    expect(formatSetData({ name: 'notes', kind: 'append', value: 'plain words' })).toBe("${execution.setVariable('notes', lists.append(execution.getVariable('notes'), 'plain words'))}");
  });
});
