import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FormDefinition } from '../../usecases/catalog';
import { buildCatalog, decisionInputs, decisionOutputs, formReads, juelVariables, usagesOf, type CatalogInputs } from './variableCatalog';

const usecases = resolve(__dirname, '../../../../usecases');
const read = (rel: string) => readFileSync(join(usecases, rel), 'utf8');
const dirs = readdirSync(usecases, { withFileTypes: true }).filter((d) => d.isDirectory());
const forms: FormDefinition[] = dirs.filter((d) => existsSync(join(usecases, d.name, 'forms'))).flatMap((d) => readdirSync(join(usecases, d.name, 'forms')).map((f) => JSON.parse(read(join(d.name, 'forms', f)))));
const decisions = dirs.filter((d) => existsSync(join(usecases, d.name, 'dmn'))).flatMap((d) => readdirSync(join(usecases, d.name, 'dmn')).map((f) => ({ key: /id="([^"]+)"/.exec(read(join(d.name, 'dmn', f)).split('<decision ')[1] ?? '')?.[1] ?? f, xml: read(join(d.name, 'dmn', f)) })));

const inputs: CatalogInputs = {
  processes: [
    { key: 'creditApproval', name: 'Credit approval', xml: read('credit-approval-routing/bpmn/credit-approval.bpmn20.xml') },
    { key: 'clientOnboarding', name: 'Client onboarding', xml: read('client-onboarding/bpmn/client-onboarding.bpmn20.xml') },
    { key: 'kycReview', name: 'KYC review', xml: read('client-onboarding/bpmn/kyc-review.bpmn20.xml') }
  ],
  forms,
  decisions,
  connectors: [
    { name: 'sanctionsScreeningConnector', label: 'Sanctions screening', reads: ['legalName', 'countryOfIncorporation', 'principalOwner'], writes: ['sanctionsHit', 'sanctionsMatches'] },
    { name: 'pepCheckConnector', label: 'PEP check', reads: ['principalOwner'], writes: ['pepHit', 'pepDetails'] },
    { name: 'adverseMediaConnector', label: 'Adverse media', reads: ['legalName'], writes: ['adverseMediaScore', 'adverseMediaHeadlines'] }
  ],
  agents: [{ topic: 'ai-document-review', label: 'AI document review', description: '', reads: ['legalName', 'entityType', 'documentsProvided'], writes: ['docConfidence', 'docReviewSummary', 'missingDocuments'] }]
};

describe('variable catalogue', () => {
  it('finds where each variable of the KYC review comes from and what sees it', async () => {
    const catalogs = await buildCatalog(inputs);
    const kyc = catalogs.get('kycReview')!;
    expect(kyc).toBeDefined();
    const byName = new Map(kyc.variables.map((v) => [v.name, v]));

    // Connectors, the agent, the rules tables, listeners and the task forms all write variables
    expect(byName.get('sanctionsHit')?.sources.map((s) => s.kind)).toEqual(['connector']);
    expect(byName.get('docConfidence')?.sources.map((s) => `${s.kind}:${s.elementId}`).sort()).toEqual(['agent:aiReview', 'listener:aiFallback'].sort());
    expect(byName.get('riskRating')?.sources[0]).toMatchObject({ kind: 'rules', step: expect.stringContaining('kycRiskRating') });
    expect(byName.get('kycDecision')?.sources.map((s) => s.kind).sort()).toEqual(['setValue', 'setValue', 'taskForm']);
    expect(byName.get('reviewComments')?.type).toBe('text');
    expect(byName.get('eddRequired')?.type).toBe('yesNo');

    // The analyst's form reads the case details; the path conditions read the decision
    expect(byName.get('legalName')?.readBy.some((r) => r.elementId === 'analystReview' && r.how === 'form')).toBe(true);
    expect(byName.get('kycDecision')?.readBy.some((r) => r.how === 'condition')).toBe(true);

    // Availability follows the flow: screening results exist at the analyst review (and so does the
    // decision, because "more information" loops back to it); nothing from the review exists at screening
    const atReview = kyc.availableAt.analystReview;
    expect(atReview).toEqual(expect.arrayContaining(['sanctionsHit', 'pepHit', 'adverseMediaScore', 'riskRating', 'docConfidence', 'kycDecision']));
    expect(kyc.availableAt.sanctions).not.toContain('kycDecision');
    expect(kyc.availableAt.sanctions).not.toContain('riskRating');
    expect(kyc.availableAt.seniorReview).toContain('kycDecision');
    expect(kyc.steps.find((s) => s.id === 'analystReview')).toMatchObject({ type: 'UserTask', formKey: 'kyc-review' });
  });

  it('starts a case with the start form fields and carries sub-process outputs back', async () => {
    const catalogs = await buildCatalog(inputs);
    const onboarding = catalogs.get('clientOnboarding')!;
    const byName = new Map(onboarding.variables.map((v) => [v.name, v]));
    expect(byName.get('legalName')?.sources[0]).toMatchObject({ kind: 'startForm', step: 'New corporate client' });
    expect(byName.get('initiator')?.sources[0].kind).toBe('engine');
    expect(byName.get('caseReference')).toMatchObject({ type: 'text', sources: [{ kind: 'setValue' }] });
    expect(onboarding.availableAt.kyc).toContain('caseReference');
    expect(byName.get('riskRating')?.sources[0]).toMatchObject({ kind: 'subProcess', elementId: 'kyc' });
    // Everything in the start form is available at the first step after the start
    const firstSteps = onboarding.steps.filter((s) => s.type !== 'StartEvent' && s.type !== 'SequenceFlow');
    expect(firstSteps.length).toBeGreaterThan(0);
    expect(onboarding.availableAt.kyc).toEqual(expect.arrayContaining(['legalName', 'entityType', 'countryOfIncorporation']));

    const credit = catalogs.get('creditApproval')!;
    expect(credit.availableAt.approve).toEqual(expect.arrayContaining(['borrower', 'exposureAmount', 'approverLevel']));
    expect(usagesOf('kyc-review', catalogs, forms)).toEqual([{ processKey: 'kycReview', processName: 'KYC review', elementId: 'analystReview', step: 'KYC analyst review' }]);
    expect(usagesOf('credit-request', catalogs, forms)[0]).toMatchObject({ processKey: 'creditApproval', elementId: null });
  });

  it('reads tables, expressions and forms', () => {
    expect(decisionOutputs(read('client-onboarding/dmn/kyc-risk-rating.dmn')).map((o) => o.name)).toEqual(expect.arrayContaining(['riskRating']));
    expect(juelVariables("${riskRating == 'HIGH' ? 80 : 50}")).toEqual(['riskRating']);
    expect(juelVariables('${kycDecision == "REJECT" && !sanctionsHit}')).toEqual(['kycDecision', 'sanctionsHit']);
    const form: FormDefinition = {
      key: 'x',
      title: 'x',
      context: ['legalName'],
      schema: { type: 'object', properties: { decision: { type: 'string' }, reason: { type: 'string' } } },
      uiSchema: { reason: { 'ui:rules': { visible: 'decision = "REJECT" and riskRating = "HIGH"' } }, 'ui:layout': { version: 2, blocks: [{ row: [{ display: 'pepHit' }, { text: 'Score {{adverseMediaScore}}' }] }] } }
    };
    expect(formReads(form).sort()).toEqual(['adverseMediaScore', 'legalName', 'pepHit', 'riskRating']);
  });
});

describe('variable catalogue: called processes', () => {
  it('passes the caller\'s variables into a sub-process that inherits them', async () => {
    const catalogs = await buildCatalog(inputs);
    const kyc = catalogs.get('kycReview')!;
    expect(kyc.availableAt.analystReview).toEqual(expect.arrayContaining(['legalName', 'entityType', 'countryOfIncorporation']));
    expect(kyc.variables.find((v) => v.name === 'legalName')?.sources[0]).toMatchObject({ kind: 'parent', step: expect.stringContaining('Client onboarding') });
    expect(kyc.availableAt.sanctions).toContain('legalName');
  });
});

describe('rules tasks and the data they need', () => {
  const requestForm = {
    key: 'limit-request',
    title: 'Limit request',
    schema: { type: 'object', properties: { requestedAmount: { type: 'number' }, internalRating: { type: 'string' }, sector: { type: 'string' } } },
    uiSchema: {}
  } as unknown as FormDefinition;
  const process = (table: string) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="limitRequest" name="Limit request">
    <startEvent id="start" flowable:formKey="limit-request" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="grade" />
    <serviceTask id="grade" name="Grade the risk" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>creditRiskGrade</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f2" sourceRef="grade" targetRef="level" />
    <serviceTask id="level" name="Decide approval level" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>${table}</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f3" sourceRef="level" targetRef="end" />
    <endEvent id="end" />
  </process>
</definitions>`;
  const catalogFor = async (table: string) =>
    (await buildCatalog({ ...inputs, forms: [...forms, requestForm], processes: [{ key: 'limitRequest', name: 'Limit request', xml: process(table) }] })).get('limitRequest')!;

  it('reads the case data from the input columns of a table', () => {
    expect(decisionInputs(decisions.find((d) => d.key === 'riskAppetite')!.xml)).toEqual(['sector', 'riskGrade', 'requestedAmount']);
    expect(decisionInputs(decisions.find((d) => d.key === 'approvalAuthority')!.xml)).toEqual(['exposureAmount', 'internalRating']);
  });

  it('flags the table that needs data nothing provides, and not the right one', async () => {
    const wrong = await catalogFor('approvalAuthority');
    expect(wrong.problems).toHaveLength(1);
    expect(wrong.problems[0]).toMatchObject({ elementId: 'level', step: 'Decide approval level' });
    expect(wrong.problems[0].message).toContain('exposureAmount');
    expect(wrong.problems[0].message).not.toContain('internalRating, ');

    const right = await catalogFor('creditAuthority');
    expect(right.problems).toEqual([]);
    // what the first rules task wrote is available to the second
    expect(right.availableAt.level).toEqual(expect.arrayContaining(['riskGrade', 'requestedAmount']));
  });
});

describe('repeated steps', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="repeat" name="Repeat">
    <startEvent id="start" flowable:formKey="limit-request" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="each" />
    <subProcess id="each" name="Assess each section">
      <multiInstanceLoopCharacteristics flowable:collection="sections" flowable:elementVariable="section" />
      <startEvent id="s2" /><sequenceFlow id="f3" sourceRef="s2" targetRef="draft" />
      <serviceTask id="draft" name="Draft" flowable:type="external-worker" flowable:topic="ai-draft" />
      <sequenceFlow id="f4" sourceRef="draft" targetRef="e2" /><endEvent id="e2" />
    </subProcess>
    <sequenceFlow id="f2" sourceRef="each" targetRef="end" />
    <endEvent id="end" />
  </process>
</definitions>`;
  const withList = { key: 'limit-request', title: 'Limit request', schema: { type: 'object', properties: { sections: { type: 'array', items: { type: 'object' } } } }, uiSchema: {} } as unknown as FormDefinition;
  const withoutList = { ...withList, schema: { type: 'object', properties: { other: { type: 'string' } } } } as unknown as FormDefinition;

  it('makes the item and the counters available inside the repeated step and its children', async () => {
    const catalog = (await buildCatalog({ ...inputs, forms: [...forms, withList], processes: [{ key: 'repeat', name: 'Repeat', xml }] })).get('repeat')!;
    expect(catalog.availableAt.each).toEqual(expect.arrayContaining(['sections', 'section', 'loopCounter', 'nrOfInstances']));
    expect(catalog.availableAt.draft).toEqual(expect.arrayContaining(['section', 'loopCounter']));
    expect(catalog.availableAt.end).not.toContain('section');
    expect(catalog.variables.find((v) => v.name === 'section')?.sources[0]).toMatchObject({ kind: 'engine', elementId: 'each' });
    expect(catalog.problems).toEqual([]);
  });

  it('flags a list nothing provides', async () => {
    const catalog = (await buildCatalog({ ...inputs, forms: [...forms, withoutList], processes: [{ key: 'repeat', name: 'Repeat', xml }] })).get('repeat')!;
    expect(catalog.problems.map((p) => p.elementId)).toEqual(['each']);
    expect(catalog.problems[0].message).toContain('sections');
  });
});

describe('expressions that read fields nothing sets', () => {
  it('flags a misspelt field in a path condition and in a queue expression', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="typo" name="Typo">
    <startEvent id="start" flowable:formKey="limit-request" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="gw" />
    <exclusiveGateway id="gw" name="Big?" default="f3" />
    <sequenceFlow id="f2" sourceRef="gw" targetRef="task"><conditionExpression xsi:type="tFormalExpression" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\${requestdAmount > 1000}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f3" sourceRef="gw" targetRef="end" />
    <userTask id="task" name="Approve" flowable:candidateGroups="\${approverLevl}" flowable:formKey="limit-request" flowable:dueDate="\${dates.today()}" />
    <sequenceFlow id="f4" sourceRef="task" targetRef="end" />
    <endEvent id="end" />
  </process>
</definitions>`;
    const form = { key: 'limit-request', title: 'Limit request', schema: { type: 'object', properties: { requestedAmount: { type: 'number' } } }, uiSchema: {} } as unknown as FormDefinition;
    const catalog = (await buildCatalog({ ...inputs, forms: [...forms, form], processes: [{ key: 'typo', name: 'Typo', xml }] })).get('typo')!;
    expect(catalog.problems.map((p) => [p.elementId, p.message])).toEqual([
      ['gw', expect.stringContaining('requestdAmount')],
      ['task', expect.stringContaining('approverLevl')]
    ]);
    // the engine helper is not a field
    expect(catalog.problems.some((p) => p.message.includes('dates'))).toBe(false);
  });
});
