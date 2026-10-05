import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from './flowable-moddle.json';
import { validateDefinitions, type ValidationContext } from './validate';

const moddle = new BpmnModdle({ flowable: flowableModdle });
const usecases = resolve(__dirname, '../../../usecases');

const ctx: ValidationContext = {
  decisionKeys: new Set(['approvalAuthority', 'countryRisk', 'kycRiskRating', 'settlementBreakRouting', 'assessmentBand', 'assessmentRouting']),
  processKeys: new Set(['creditApproval', 'kycReview', 'clientOnboarding', 'settlementException']),
  connectorNames: new Set([
    'sanctionsScreeningConnector',
    'pepCheckConnector',
    'adverseMediaConnector',
    'crmConnector',
    'tradingLimitsConnector',
    'tradeMatchingConnector',
    'settlementInstructionsConnector',
    'assessmentCriteria',
    'extractDocuments',
    'marketOutlook',
    'financialRatios',
    'bookAssessment'
  ]),
  agentTopics: new Set(['ai-document-review', 'ai-settlement-repair', 'ai-draft-section']),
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
      'trade-settlement/bpmn/settlement-exception.bpmn20.xml',
      'credit-assessment/bpmn/credit-assessment.bpmn20.xml'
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

describe('parallel joins and failure paths', () => {
  const process = (mergeWith: string) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
  <process id="p" isExecutable="true">
    <startEvent id="start" /><sequenceFlow id="a" sourceRef="start" targetRef="split" />
    <parallelGateway id="split" name="Screen" />
    <sequenceFlow id="b" sourceRef="split" targetRef="sanctions" /><sequenceFlow id="c" sourceRef="split" targetRef="media" />
    <serviceTask id="sanctions" name="Sanctions" flowable:delegateExpression="\${sanctionsScreeningConnector}" />
    <serviceTask id="media" name="Media" flowable:delegateExpression="\${adverseMediaConnector}" />
    <boundaryEvent id="failed" attachedToRef="media"><errorEventDefinition /></boundaryEvent>
    <serviceTask id="assume" name="Assume none" flowable:expression="\${execution.setVariable('adverseMediaScore', 0)}" />
    <sequenceFlow id="d" sourceRef="failed" targetRef="assume" />
    <exclusiveGateway id="merge" name="Media done" />
    <sequenceFlow id="e" sourceRef="sanctions" targetRef="join" />
    <sequenceFlow id="f" sourceRef="media" targetRef="${mergeWith === 'merge' ? 'merge' : 'join'}" />
    <sequenceFlow id="g" sourceRef="assume" targetRef="${mergeWith === 'merge' ? 'merge' : 'join'}" />
    <sequenceFlow id="h" sourceRef="merge" targetRef="join" />
    <parallelGateway id="join" name="Done" />
    <sequenceFlow id="i" sourceRef="join" targetRef="end" /><endEvent id="end" />
  </process>
</definitions>`;
  const check = async (xml: string) => validateDefinitions((await moddle.fromXML(xml)).rootElement, ctx);

  it('warns when the failure path feeds the parallel join directly', async () => {
    const problems = await check(process('join'));
    expect(problems.some((p) => p.elementId === 'join' && p.message.includes('only runs when a step fails'))).toBe(true);
  });

  it('is quiet when the failure path merges into the own path of the step first', async () => {
    const problems = await check(process('merge'));
    expect(problems.some((p) => p.message.includes('only runs when a step fails'))).toBe(false);
  });
});

describe('what the platform does not model yet', () => {
  it('warns on a script task and a signal event, asks for a message name, and stays quiet on supported elements', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">
  <message id="Message_pause" name="pause" />
  <process id="p" isExecutable="true">
    <startEvent id="start" /><sequenceFlow id="a" sourceRef="start" targetRef="script" />
    <scriptTask id="script" name="Compute" scriptFormat="groovy"><script>x = 1</script></scriptTask>
    <sequenceFlow id="b" sourceRef="script" targetRef="work" />
    <userTask id="work" name="Work" flowable:candidateGroups="X" flowable:formKey="f" />
    <boundaryEvent id="paused" attachedToRef="work"><messageEventDefinition messageRef="Message_pause" /></boundaryEvent>
    <boundaryEvent id="unnamed" attachedToRef="work"><messageEventDefinition /></boundaryEvent>
    <boundaryEvent id="sig" attachedToRef="work"><signalEventDefinition /></boundaryEvent>
    <sequenceFlow id="c" sourceRef="work" targetRef="end" />
    <sequenceFlow id="d" sourceRef="paused" targetRef="end" /><sequenceFlow id="e" sourceRef="unnamed" targetRef="end" /><sequenceFlow id="f" sourceRef="sig" targetRef="end" />
    <endEvent id="end" />
  </process>
</definitions>`;
    const problems = validateDefinitions((await moddle.fromXML(xml)).rootElement, ctx);
    const messages = problems.map((p) => p.message);
    expect(messages.some((m) => m.includes('a script task is not supported'))).toBe(true);
    expect(messages.some((m) => m.includes('a signal event is not supported'))).toBe(true);
    expect(messages.some((m) => m.includes('name the message this event waits for'))).toBe(true);
    expect(problems.filter((p) => p.elementId === 'paused')).toEqual([]);
    expect(problems.filter((p) => p.elementId === 'work')).toEqual([]);
  });
});
