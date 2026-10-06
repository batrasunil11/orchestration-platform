import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { it } from 'vitest';

// Generates usecases/credit-assessment/forms/*.form.json through the form model, so every form is guaranteed to open in
// the designer. Skipped in a normal test run; regenerate with:  GENERATE=1 npx vitest run src/forms/creditAssessmentForms.gen.test.ts
import { fromDefinition, nextId, toDefinition, type BlockSpec, type ColumnSpec, type FieldSpec, type FieldType, type FormSpec } from './fieldModel';

const dir = resolve(__dirname, '../../../usecases/credit-assessment/forms');
mkdirSync(dir, { recursive: true });
const f = (type: FieldType, name: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({ id: nextId('c'), name, label, type, required: false, span: 12, ...extra });
const row = (...cells: FieldSpec[]): BlockSpec => ({ kind: 'row', id: nextId('r'), cells });
const display = (variable: string, label: string, span: number, format?: FieldSpec['format'], rules?: FieldSpec['rules']) => f('display', `show_${variable.replace(/\W/g, '_')}`, label, { variable, format, span, rules });
const callout = (text: string, severity: FieldSpec['severity'], span = 12, rules?: FieldSpec['rules']) => f('callout', nextId('note'), '', { text, severity, span, rules });
const textBlock = (text: string, span = 12) => f('textBlock', nextId('text'), '', { text, span });
const details = (...variables: string[]) => f('caseDetails', nextId('details'), 'Case details', { variables, span: 12 });
const section = (title: string, blocks: BlockSpec[], extra: Partial<Extract<BlockSpec, { kind: 'section' }>> = {}): BlockSpec => ({ kind: 'section', id: nextId('s'), title, blocks, ...extra });
const tabs = (...t: [string, BlockSpec[]][]): BlockSpec => ({ kind: 'tabs', id: nextId('t'), tabs: t.map(([label, blocks]) => ({ id: nextId('tab'), label, blocks })) });
const save = (spec: FormSpec) => {
  const def = toDefinition(spec);
  if (!fromDefinition(def)) throw new Error(`${spec.key} is not representable in the designer`);
  // processKey marks the start form of the process; the task forms carry none
  writeFileSync(join(dir, `${spec.key}.form.json`), JSON.stringify(spec.key === 'ca-setup' ? { ...def, processKey: 'creditAssessment' } : def, null, 2) + '\n');
};

const SECTIONS: [string, string, number][] = [
  ['businessProfile', 'Business profile', 0.15],
  ['industryOutlook', 'Industry outlook', 0.15],
  ['financialStrength', 'Financial strength', 0.25],
  ['cashFlowLeverage', 'Cash flow and leverage', 0.25],
  ['managementGovernance', 'Management and governance', 0.1],
  ['facilityStructure', 'Facility structure', 0.1]
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const RATING_OPTIONS = ['A', 'B', 'C', 'D', 'E'].map((v) => ({ value: v, label: v }));
const evidenceColumns: ColumnSpec[] = [
  { name: 'n', label: '#', type: 'number' },
  { name: 'source', label: 'Source', type: 'text' },
  { name: 'page', label: 'Page / as of', type: 'text' },
  { name: 'excerpt', label: 'Excerpt', type: 'text' }
];
// points per rating: A 100, B 80, C 60, D 40, E 20; the weighted sum is the indicative score
const points = (name: string) => `(100 - 20 * string length(substring before("ABCDE", ${name})))`;
const weighted = SECTIONS.map(([id, , w]) => `${points(`rating${cap(id)}`)} * ${w}`).join(' + ');
const bandExpr = `if weightedScore >= 85 then "STRONG" else if weightedScore >= 70 then "GOOD" else if weightedScore >= 55 then "ADEQUATE" else if weightedScore >= 40 then "WEAK" else "POOR"`;

it.skipIf(!process.env.GENERATE)('generates the credit assessment forms', () => {
  // the start form
  save({
    key: 'ca-setup',
    title: 'New credit assessment',
    context: [],
    blocks: [
      row(textBlock('Pick the borrower, attach the financial documents and describe the facility. The platform extracts the documents, pulls market and financial data, and drafts each section of the assessment for you to review.')),
      row(f('autocomplete', 'counterparty', 'Borrower', { required: true, source: 'lookup', lookup: 'crmClients', storeRecord: true, span: 6 }), f('link', nextId('d'), 'Open in the CRM', { href: 'https://crm.example.com/clients/{{counterparty.value}}', button: true, icon: 'openInNew', span: 3 }), f('calculated', 'clientId', 'Client id', { expression: 'counterparty.value', resultType: 'text', span: 3 })),
      row(f('calculated', 'legalName', 'Legal name', { expression: 'counterparty.label', resultType: 'text', span: 4 }), f('calculated', 'sector', 'Sector', { expression: 'counterparty.sector', resultType: 'text', span: 4 }), f('calculated', 'currentExposure', 'Current exposure', { expression: 'counterparty.currentExposure', resultType: 'number', format: 'amount', span: 4 })),
      row(f('select', 'facilityType', 'Facility type', { required: true, options: [{ value: 'REVOLVER', label: 'Revolving credit' }, { value: 'TERM', label: 'Term loan' }, { value: 'GUARANTEE', label: 'Guarantee' }], span: 4 }), f('amount', 'requestedExposure', 'Requested exposure', { required: true, currency: 'USD', min: 1, span: 4 }), f('number', 'tenorMonths', 'Tenor (months)', { min: 1, max: 360, span: 4 })),
      row(f('fileUpload', 'documents', 'Financial documents', { required: true, multiple: true, accept: '.pdf,.xlsx,.docx,.txt', maxSizeMb: 25, help: 'Annual accounts, management accounts, the information memorandum.' })),
      row(f('longText', 'purpose', 'Purpose of the facility', { rows: 3 })),
      row(callout('Cases with a weak leverage profile or a requested exposure of 50,000,000 or more are reviewed by the credit committee or the managing director.', 'info'))
    ]
  });

  // the review workspace: one tab per criteria section
  const sectionTabs: [string, BlockSpec[]][] = SECTIONS.map(([id, label, w]) => [
    label,
    [
      row(textBlock(`**${label}** · weight ${Math.round(w * 100)}%. The draft below was written by the AI agent from the documents and the data pulled in; edit it, keep the [n] markers that point at the evidence, and confirm or change the rating.`)),
      row(f('richText', `narrative${cap(id)}`, 'Narrative', { required: true, rows: 8 })),
      row(f('select', `rating${cap(id)}`, 'Rating', { required: true, options: RATING_OPTIONS, buttons: true, span: 6 }), f('longText', `override${cap(id)}`, 'Why the rating differs from the draft', { rows: 2, span: 6, rules: { visible: `rating${cap(id)} != ratingDraft${cap(id)}` } })),
      section('Evidence', [row(f('table', `evidence${cap(id)}`, 'Citations', { readOnly: true, columns: evidenceColumns }))], { collapsible: true })
    ]
  ]);
  save({
    key: 'ca-review',
    title: 'Credit assessment review',
    context: [],
    openAs: 'page',
    blocks: [
      row(details('caseReference', 'legalName', 'facilityType', 'requestedExposure', 'tenorMonths', 'currentExposure')),
      tabs(
        [
          'Overview',
          [
            row(display('counterparty.label', 'Borrower', 3), display('counterparty.country', 'Country', 3), display('sector', 'Sector', 3), display('counterparty.internalRating', 'Internal rating', 3)),
            row(display('outlook.outlook', 'Sector outlook', 3), display('outlook.score', 'Outlook score', 3), display('ratios.netDebtToEbitda', 'Net debt / EBITDA', 3), display('ratios.interestCover', 'Interest cover', 3)),
            row(display('documents', 'Documents', 6), f('actionButton', nextId('d'), 'Refresh client record', { action: 'callSource', lookup: 'crmClients', query: 'clientId', writes: { currentExposure: 'currentExposure' }, icon: 'refresh', span: 3 }), f('link', nextId('d'), 'Open in the CRM', { href: 'https://crm.example.com/clients/{{clientId}}', button: true, icon: 'openInNew', span: 3 })),
            // a component of the application embedding the form (the platform registers ExposureChart), and a button the application handles
            row(
              f('appComponent', 'exposureView', 'Exposure before and after the request', { component: 'ExposureChart', componentProps: { current: 'currentExposure', requested: 'requestedExposure' }, height: 200, span: 8 }),
              f('actionButton', nextId('d'), 'Open the client file', { action: 'appEvent', eventName: 'openClient', icon: 'openInNew', span: 4 })
            ),
            row(display('purpose', 'Purpose', 12)),
            row(display('additionalInformation', 'Additional information from the relationship manager', 12, undefined, { visible: 'additionalInformation != null' }))
          ]
        ],
        ...sectionTabs,
        [
          'Summary',
          [
            row(f('calculated', 'weightedScore', 'Weighted score', { expression: weighted, resultType: 'number', span: 4 }), f('calculated', 'indicativeBand', 'Indicative band', { expression: bandExpr, resultType: 'text', span: 4 }), display('requestedExposure', 'Requested exposure', 4, 'amount')),
            row(callout('The final band and the review route are decided by the rules tables after you submit: an E on cash flow and leverage, or a score under 55, needs the credit committee.', 'info')),
            row(f('richText', 'summary', 'Summary and recommendation', { required: true, rows: 6 }))
          ]
        ],
        [
          'Decision',
          [
            row(f('longText', 'reviewComments', 'Comments', { rows: 3, rules: { required: 'reviewDecision in ["REQUEST_INFO", "REGENERATE"]' } })),
            row(
              f('decision', 'reviewDecision', 'Decision', {
                options: [
                  { value: 'RECOMMEND', label: 'Recommend for approval', colour: 'success' },
                  { value: 'REGENERATE', label: 'Regenerate the drafts', colour: 'warning' },
                  { value: 'REQUEST_INFO', label: 'Ask the relationship manager' },
                  { value: 'DECLINE', label: 'Decline', colour: 'error' }
                ]
              })
            )
          ]
        ]
      )
    ]
  });

  save({
    key: 'ca-more-info',
    title: 'More information for the assessment',
    context: [],
    blocks: [
      row(details('caseReference', 'legalName', 'requestedExposure')),
      row(display('reviewComments', 'What the analyst asked for', 12)),
      row(f('longText', 'additionalInformation', 'Additional information', { required: true, rows: 4 })),
      row(f('fileUpload', 'additionalDocuments', 'More documents (optional)', { multiple: true, accept: '.pdf,.xlsx,.docx,.txt' })),
      row(f('decision', 'moreInfoSent', 'Send', { options: [{ value: 'RESUBMIT', label: 'Send back to the analyst' }] }))
    ]
  });

  save({
    key: 'ca-approval',
    title: 'Credit assessment approval',
    context: [],
    openAs: 'page',
    blocks: [
      row(details('caseReference', 'legalName', 'requestedExposure', 'overallBand', 'weightedScore', 'committeeRequired')),
      row(callout('An E on cash flow and leverage made the committee mandatory.', 'warning', 12, { visible: 'ratingCashFlowLeverage = "E"' })),
      section('The analyst’s assessment', [
        row(f('richText', 'summary', 'Summary and recommendation', { readOnly: true, rows: 6 })),
        row(...SECTIONS.slice(0, 3).map(([id, label]) => display(`rating${cap(id)}`, label, 4))),
        row(...SECTIONS.slice(3).map(([id, label]) => display(`rating${cap(id)}`, label, 4)))
      ]),
      ...SECTIONS.map(([id, label]) => section(label, [row(f('richText', `narrative${cap(id)}`, 'Narrative', { readOnly: true, rows: 6 })), row(f('table', `evidence${cap(id)}`, 'Citations', { readOnly: true, columns: evidenceColumns }))], { collapsible: true, collapsed: true })),
      row(f('longText', 'approvalComments', 'Comments', { rows: 3 })),
      row(f('decision', 'approvalDecision', 'Decision', { options: [{ value: 'APPROVE', label: 'Approve', colour: 'success' }, { value: 'DECLINE', label: 'Decline', colour: 'error' }] }))
    ]
  });

  save({
    key: 'ca-booked',
    title: 'Assessment booked',
    context: [],
    blocks: [
      row(details('caseReference', 'legalName', 'overallBand', 'assessmentId', 'assessmentValidUntil')),
      row(callout('The assessment is booked in the core credit system under {{assessmentId}}, valid until {{assessmentValidUntil}}.', 'success')),
      row(f('decision', 'bookingAcknowledged', 'Acknowledge', { options: [{ value: 'DONE', label: 'Done' }] }))
    ]
  });

  save({
    key: 'ca-overdue',
    title: 'Overdue assessment review',
    context: [],
    blocks: [
      row(details('caseReference', 'legalName', 'requestedExposure', 'reviewQueue')),
      row(callout('The review of this assessment is overdue.', 'warning')),
      row(f('decision', 'overdueAcknowledged', 'Acknowledge', { options: [{ value: 'NOTED', label: 'Noted' }] }))
    ]
  });
});
