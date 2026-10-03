// Everything the UI knows about the demo use cases: models, their starting files, tests and forms.
// In a later phase this comes from the model registry; for now the files ship with the UI.

import creditApprovalBpmn from '../../../usecases/credit-approval-routing/bpmn/credit-approval.bpmn20.xml?raw';
import approvalAuthorityDmn from '../../../usecases/credit-approval-routing/dmn/approval-authority.dmn?raw';
import approvalAuthorityTests from '../../../usecases/credit-approval-routing/tests/approval-authority.tests.json';
import creditRequestForm from '../../../usecases/credit-approval-routing/forms/credit-request.form.json';
import creditApprovalForm from '../../../usecases/credit-approval-routing/forms/credit-approval.form.json';

import clientOnboardingBpmn from '../../../usecases/client-onboarding/bpmn/client-onboarding.bpmn20.xml?raw';
import kycReviewBpmn from '../../../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml?raw';
import countryRiskDmn from '../../../usecases/client-onboarding/dmn/country-risk.dmn?raw';
import kycRiskRatingDmn from '../../../usecases/client-onboarding/dmn/kyc-risk-rating.dmn?raw';
import countryRiskTests from '../../../usecases/client-onboarding/tests/country-risk.tests.json';
import kycRiskRatingTests from '../../../usecases/client-onboarding/tests/kyc-risk-rating.tests.json';
import onboardingRequestForm from '../../../usecases/client-onboarding/forms/onboarding-request.form.json';
import kycReviewForm from '../../../usecases/client-onboarding/forms/kyc-review.form.json';
import seniorReviewForm from '../../../usecases/client-onboarding/forms/senior-review.form.json';
import moreInformationForm from '../../../usecases/client-onboarding/forms/more-information.form.json';
import chaseOverdueForm from '../../../usecases/client-onboarding/forms/chase-overdue.form.json';
import clientOnboardedForm from '../../../usecases/client-onboarding/forms/client-onboarded.form.json';
import onboardingDeclinedForm from '../../../usecases/client-onboarding/forms/onboarding-declined.form.json';

import settlementExceptionBpmn from '../../../usecases/trade-settlement/bpmn/settlement-exception.bpmn20.xml?raw';
import settlementBreakRoutingDmn from '../../../usecases/trade-settlement/dmn/settlement-break-routing.dmn?raw';
import settlementBreakRoutingTests from '../../../usecases/trade-settlement/tests/settlement-break-routing.tests.json';
import tradeFeedForm from '../../../usecases/trade-settlement/forms/trade-feed.form.json';
import settlementBreakForm from '../../../usecases/trade-settlement/forms/settlement-break.form.json';
import cutoffEscalationForm from '../../../usecases/trade-settlement/forms/cutoff-escalation.form.json';

import galleryTradeTicketForm from '../../../usecases/form-gallery/forms/trade-ticket.form.json';
import galleryOnboardingFullForm from '../../../usecases/form-gallery/forms/onboarding-full.form.json';
import galleryCreditMemoForm from '../../../usecases/form-gallery/forms/credit-memo.form.json';

import type { DecisionTestCase } from '../api/models';

export interface FormDefinition {
  key: string;
  title: string;
  /** Set on start forms: the process this form starts */
  processKey?: string;
  /** Process variables shown read-only above the form */
  context: string[];
  schema: Record<string, unknown>;
  uiSchema: Record<string, unknown>;
}

export interface ProcessModel {
  key: string;
  name: string;
  fileName: string;
  xml: string;
  hint: string;
}

export interface DecisionModel {
  key: string;
  name: string;
  fileName: string;
  xml: string;
  tests: DecisionTestCase[];
  hint: string;
}

export interface UseCase {
  id: string;
  name: string;
  summary: string;
  processes: ProcessModel[];
  decisions: DecisionModel[];
  forms: FormDefinition[];
}

const asForm = (f: unknown) => f as FormDefinition;
const asTests = (t: unknown) => t as DecisionTestCase[];

export const USE_CASES: UseCase[] = [
  {
    id: 'credit-approval-routing',
    name: 'Credit approval routing',
    summary: 'A credit request is routed to the right approver by a rules table analysts own.',
    processes: [
      {
        key: 'creditApproval',
        name: 'Credit Approval Routing',
        fileName: 'credit-approval.bpmn20.xml',
        xml: creditApprovalBpmn,
        hint: 'Who approves is decided by the Approval Authority rules table, not by the diagram.'
      }
    ],
    decisions: [
      {
        key: 'approvalAuthority',
        name: 'Approval Authority',
        fileName: 'approval-authority.dmn',
        xml: approvalAuthorityDmn,
        tests: asTests(approvalAuthorityTests),
        hint: 'Exposure and rating decide the approver level. Rows are checked top to bottom.'
      }
    ],
    forms: [asForm(creditRequestForm), asForm(creditApprovalForm)]
  },
  {
    id: 'client-onboarding',
    name: 'Client onboarding + KYC',
    summary: 'Parallel screening, an AI document review, two rules tables, four-eyes approval and SLA escalation.',
    processes: [
      {
        key: 'clientOnboarding',
        name: 'Corporate Client Onboarding',
        fileName: 'client-onboarding.bpmn20.xml',
        xml: clientOnboardingBpmn,
        hint: 'Calls the reusable KYC review, then sets the client up or informs the relationship manager.'
      },
      {
        key: 'kycReview',
        name: 'KYC Review',
        fileName: 'kyc-review.bpmn20.xml',
        xml: kycReviewBpmn,
        hint: 'Checks run in parallel; the AI review falls back to a human after 90 seconds; rules pick the review level.'
      }
    ],
    decisions: [
      {
        key: 'kycRiskRating',
        name: 'KYC Risk Rating',
        fileName: 'kyc-risk-rating.dmn',
        xml: kycRiskRatingDmn,
        tests: asTests(kycRiskRatingTests),
        hint: 'Combines the screening results into a rating, a review level (AUTO, ANALYST, SENIOR) and an EDD flag.'
      },
      {
        key: 'countryRisk',
        name: 'Country Risk',
        fileName: 'country-risk.dmn',
        xml: countryRiskDmn,
        tests: asTests(countryRiskTests),
        hint: 'Illustrative country bands for the demo. Move a country between rows and redeploy.'
      }
    ],
    forms: [
      asForm(onboardingRequestForm),
      asForm(kycReviewForm),
      asForm(seniorReviewForm),
      asForm(moreInformationForm),
      asForm(chaseOverdueForm),
      asForm(clientOnboardedForm),
      asForm(onboardingDeclinedForm)
    ]
  },
  {
    id: 'trade-settlement',
    name: 'Trade settlement exceptions',
    summary: 'Every trade is matched; breaks are routed by rules, repaired automatically where allowed, otherwise worked by ops with an AI suggestion.',
    processes: [
      {
        key: 'settlementException',
        name: 'Trade Settlement Exceptions',
        fileName: 'settlement-exception.bpmn20.xml',
        xml: settlementExceptionBpmn,
        hint: 'Matched trades settle straight through. Breaks go through the routing table, an optional auto-repair, an AI suggestion and an ops task with a cutoff timer.'
      }
    ],
    decisions: [
      {
        key: 'settlementBreakRouting',
        name: 'Settlement Break Routing',
        fileName: 'settlement-break-routing.dmn',
        xml: settlementBreakRoutingDmn,
        tests: asTests(settlementBreakRoutingTests),
        hint: 'Break type, size, counterparty tier and time to cutoff decide the desk, the priority and whether to try an automatic repair.'
      }
    ],
    forms: [asForm(tradeFeedForm), asForm(settlementBreakForm), asForm(cutoffEscalationForm)]
  },
  {
    id: 'form-gallery',
    name: 'Form gallery',
    summary: 'Three forms that show every control and layout the designer offers: a trade ticket, a full onboarding intake and a credit memo.',
    processes: [],
    decisions: [],
    forms: [asForm(galleryTradeTicketForm), asForm(galleryOnboardingFullForm), asForm(galleryCreditMemoForm)]
  }
];

export const ALL_PROCESSES = USE_CASES.flatMap((u) => u.processes);
export const ALL_DECISIONS = USE_CASES.flatMap((u) => u.decisions);
export const ALL_FORMS = USE_CASES.flatMap((u) => u.forms);
export const START_FORMS = ALL_FORMS.filter((f) => f.processKey);

export const formByKey = (key: string | null | undefined) => ALL_FORMS.find((f) => f.key === key);

/** All models in deploy order (forms and rules before the processes that use them, sub-processes before parents). */
export const DEPLOY_ORDER = USE_CASES.flatMap((u) => [
  ...u.forms.map((f) => ({ type: 'FORM' as const, key: f.key, fileName: `${f.key}.form.json`, xml: JSON.stringify(f, null, 2) })),
  ...u.decisions.map((d) => ({ type: 'DMN' as const, key: d.key, fileName: d.fileName, xml: d.xml })),
  ...[...u.processes].reverse().map((p) => ({ type: 'BPMN' as const, key: p.key, fileName: p.fileName, xml: p.xml }))
]);
