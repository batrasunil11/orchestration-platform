import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from '../flowable-moddle.json';
import {
  agentTopic,
  conditionBody,
  connectorName,
  decisionKey,
  elementLabel,
  formatSetVariable,
  isDefaultFlow,
  outMappings,
  parseSetVariable,
  serviceKind,
  timerDuration
} from './elementModel';

const load = async (file: string) => {
  const xml = readFileSync(resolve(__dirname, '../../../../usecases', file), 'utf8');
  const moddle = new BpmnModdle({ flowable: flowableModdle });
  const { rootElement } = await moddle.fromXML(xml);
  const process = rootElement.rootElements.find((r: { $type: string }) => r.$type === 'bpmn:Process');
  return (id: string) => process.flowElements.find((e: { id: string }) => e.id === id);
};

describe('element model readers', () => {
  it('recognises what each system step does in the KYC review', async () => {
    const byId = await load('client-onboarding/bpmn/kyc-review.bpmn20.xml');
    expect(serviceKind(byId('countryRisk'))).toBe('rules');
    expect(decisionKey(byId('riskRating'))).toBe('kycRiskRating');
    expect(serviceKind(byId('sanctions'))).toBe('connector');
    expect(connectorName(byId('sanctions'))).toBe('sanctionsScreeningConnector');
    expect(serviceKind(byId('aiReview'))).toBe('agent');
    expect(agentTopic(byId('aiReview'))).toBe('ai-document-review');
    expect(serviceKind(byId('autoApprove'))).toBe('expression');
    expect(elementLabel(byId('aiReview'))).toBe('AI agent task');
    expect(elementLabel(byId('analystReview'))).toBe('Human task');
    expect(elementLabel(byId('aiTimeout'))).toBe('Timer on a step');
    expect(timerDuration(byId('aiTimeout'))).toBe('PT90S');
  });

  it('reads gateway paths and call activity mappings', async () => {
    const kyc = await load('client-onboarding/bpmn/kyc-review.bpmn20.xml');
    expect(conditionBody(kyc('f_to_auto'))).toBe("${reviewLevel == 'AUTO'}");
    expect(isDefaultFlow(kyc('f_to_analyst'))).toBe(true);
    expect(isDefaultFlow(kyc('f_to_auto'))).toBe(false);

    const onboarding = await load('client-onboarding/bpmn/client-onboarding.bpmn20.xml');
    const mappings = outMappings(onboarding('kyc'));
    expect(mappings.length).toBe(11);
    expect(mappings[0]).toEqual({ source: 'riskRating', target: 'riskRating' });
  });

  it('reads and writes "set case data" expressions', () => {
    expect(parseSetVariable("${execution.setVariable('kycDecision', 'APPROVE')}")).toEqual({ name: 'kycDecision', value: 'APPROVE' });
    expect(parseSetVariable("${execution.setVariable('kycDecision', seniorDecision)}")).toEqual({ name: 'kycDecision', value: 'seniorDecision', reference: true });
    expect(parseSetVariable('${something else}')).toBeNull();
    expect(parseSetVariable("${execution.setVariable('x', 'ONB-'.concat(y))}")).toBeNull();
    expect(formatSetVariable({ name: 'kycDecision', value: 'APPROVE' })).toBe("${execution.setVariable('kycDecision', 'APPROVE')}");
    expect(formatSetVariable({ name: 'docConfidence', value: '0.0' })).toBe("${execution.setVariable('docConfidence', 0.0)}");
    expect(formatSetVariable({ name: 'kycDecision', value: 'seniorDecision', reference: true })).toBe("${execution.setVariable('kycDecision', seniorDecision)}");
    expect(formatSetVariable({ name: 'note', value: 'needs manual review' })).toBe("${execution.setVariable('note', 'needs manual review')}");
    const roundTrip = "${execution.setVariable('docReviewSummary', 'AI review unavailable; documents need manual review')}";
    expect(formatSetVariable(parseSetVariable(roundTrip)!)).toBe(roundTrip);
  });
});
