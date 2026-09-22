import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from './flowable-moddle.json';
import { validateDefinitions, type ValidationContext } from './validate';

const moddle = new BpmnModdle({ flowable: flowableModdle });
const usecases = resolve(__dirname, '../../../usecases');

const ctx: ValidationContext = {
  decisionKeys: new Set(['approvalAuthority', 'countryRisk', 'kycRiskRating', 'settlementBreakRouting']),
  processKeys: new Set(['creditApproval', 'kycReview', 'clientOnboarding', 'settlementException']),
  connectorNames: new Set([
    'sanctionsScreeningConnector',
    'pepCheckConnector',
    'adverseMediaConnector',
    'crmConnector',
    'tradingLimitsConnector',
    'tradeMatchingConnector',
    'settlementInstructionsConnector'
  ]),
  agentTopics: new Set(['ai-document-review', 'ai-settlement-repair']),
  formKeys: new Set()
};

const validateFile = async (file: string) => {
  const { rootElement } = await moddle.fromXML(readFileSync(resolve(usecases, file), 'utf8'));
  return validateDefinitions(rootElement, ctx);
};

describe('process validation', () => {
  it('passes the demo processes', async () => {
    for (const file of [
      'credit-approval-routing/bpmn/credit-approval.bpmn20.xml',
      'client-onboarding/bpmn/kyc-review.bpmn20.xml',
      'client-onboarding/bpmn/client-onboarding.bpmn20.xml',
      'trade-settlement/bpmn/settlement-exception.bpmn20.xml'
    ]) {
      const problems = await validateFile(file);
      expect(problems.filter((p) => p.level === 'error'), file).toEqual([]);
    }
  });

  it('explains what is missing in business language', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
  <process id="p" isExecutable="true">
    <startEvent id="start" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="rules" />
    <serviceTask id="rules" name="Decide" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>missingTable</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="f2" sourceRef="rules" targetRef="gw" />
    <exclusiveGateway id="gw" name="Which way?" />
    <sequenceFlow id="f3" sourceRef="gw" targetRef="review" />
    <sequenceFlow id="f4" sourceRef="gw" targetRef="agent" />
    <userTask id="review" name="Review" />
    <serviceTask id="agent" name="Ask the agent" flowable:type="external-worker" flowable:topic="unknown-topic" />
    <serviceTask id="nothing" name="Mystery step" />
  </process>
</definitions>`;
    const { rootElement } = await moddle.fromXML(xml);
    const problems = validateDefinitions(rootElement, ctx);
    const messages = problems.map((p) => p.message);
    expect(messages).toContain('"Decide": rules table "missingTable" is not deployed.');
    expect(messages).toContain('"Review": choose the form people fill in.');
    expect(messages).toContain('"Review": choose the queue (group) this task goes to.');
    expect(messages).toContain('Path f3 out of "Which way?" needs a condition or must be the "otherwise" path.');
    expect(messages).toContain('"Ask the agent": no agent is registered for topic "unknown-topic".');
    expect(messages).toContain('"Ask the agent": add a timer so a person takes over when the agent does not answer.');
    expect(messages).toContain('"Mystery step": choose what this step does (rules, connector, AI agent or set data).');
    expect(messages).toContain('"Mystery step": nothing leads to this step.');
    expect(messages).toContain('Process p has no end event.');
    expect(problems[0].level).toBe('error');
  });
});
