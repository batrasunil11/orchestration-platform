// Policies: the catalogue of policy documents, their versions and the rules tables read from them.
// Decisions on a version (submit, approve, return, withdraw) are tasks: complete them through tasksApi.
import { type Transport } from './http';

export type PolicyStatus = 'EXTRACTING' | 'MAKER_REVIEW' | 'CHECKER_REVIEW' | 'APPROVED' | 'DEPLOYED' | 'SUPERSEDED' | 'WITHDRAWN';

export interface Policy {
  project: string;
  key: string;
  title: string;
  reference: string | null;
  owner: string | null;
  createdBy: string | null;
  createdAt: string;
}

/** One document version of a policy */
export interface PolicyVersion {
  id: string;
  policyKey: string;
  /** 1, 2, 3: the order the documents were added in */
  version: number;
  /** The version printed in the document itself */
  documentVersion: string | null;
  effectiveDate: string | null;
  changeNote: string | null;
  fileId: string;
  fileName: string;
  /** SHA-256 of the PDF: which document exactly was reviewed */
  fileHash: string;
  status: PolicyStatus;
  uploadedBy: string | null;
  uploadedAt: string;
  caseId: string | null;
  maker: string | null;
  submittedAt: string | null;
  checker: string | null;
  decidedAt: string | null;
  reviewComment: string | null;
  deploymentId: string | null;
  /** JSON: the tables as the engine numbered them */
  deployed: string | null;
  deployedAt: string | null;
  error: string | null;
  hasRules: boolean;
}

export interface PolicySummary {
  policy: Policy;
  latest: PolicyVersion | null;
  deployed: PolicyVersion | null;
  versions: number;
}

export interface PolicyColumn {
  label: string;
  expression: string;
  type: string;
}

export interface PolicyRule {
  number: number;
  /** The clause of the document the rule comes from */
  clause: string | null;
  note: string | null;
  when: string[];
  then: string[];
  /** Against the version compared with: ADDED, CHANGED or null */
  change: 'ADDED' | 'CHANGED' | null;
}

export interface PolicyTable {
  id: string;
  name: string;
  description: string | null;
  hitPolicy: string;
  versionTag: string | null;
  inputs: PolicyColumn[];
  outputs: PolicyColumn[];
  rules: PolicyRule[];
  /** Ids of the tables whose answer this one reads */
  requires: string[];
  /** Ids of the facts this one reads */
  reads: string[];
  change: 'ADDED' | 'CHANGED' | null;
  /** Rules of the compared version that are gone */
  removed: PolicyRule[];
}

export interface PolicyExample {
  name: string;
  decision: string;
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
}

export interface PolicyExampleResult extends PolicyExample {
  passed: boolean;
  actual: Record<string, unknown>;
  /** Per table evaluated on the way, the rule numbers that fired */
  matchedRules: Record<string, number[]>;
  error: string | null;
}

export interface PolicyVersionView {
  version: PolicyVersion;
  policy: Policy;
  rules: { id: string; name: string; tables: PolicyTable[]; facts: { id: string; name: string }[] } | null;
  extraction: {
    extractor: string;
    title: string | null;
    reference: string | null;
    summary: string | null;
    inputs: { name: string; label: string; type: string; description: string | null }[];
    tests: PolicyExample[];
  } | null;
  /** The version number the tables are marked against, when there is an earlier deployed one */
  comparedWith: number | null;
  xml: string | null;
}

export function policiesApi(t: Transport) {
  return {
    /** Null when the engine in use has no policy catalogue (it needs Camunda) */
    list: () => t.optional<PolicySummary[]>('/api/policies'),

    create: (policy: { title: string; reference?: string; owner?: string; key?: string }) => t.post<Policy>('/api/policies', policy),

    get: (policyKey: string) => t.get<{ policy: Policy; versions: PolicyVersion[] }>(`/api/policies/${encodeURIComponent(policyKey)}`),

    /** Adds an uploaded PDF (files.upload) as the next document version and starts its maker-checker case */
    addVersion: (policyKey: string, fileId: string, changeNote?: string) => t.post<PolicyVersion>(`/api/policies/${encodeURIComponent(policyKey)}/versions`, { fileId, changeNote }),

    version: (versionId: string) => t.get<PolicyVersionView>(`/api/policies/versions/${versionId}`),

    saveRules: (versionId: string, xml: string) => t.put<PolicyVersionView>(`/api/policies/versions/${versionId}/rules`, { xml }),

    saveExamples: (versionId: string, examples: PolicyExample[]) => t.put<PolicyVersionView>(`/api/policies/versions/${versionId}/tests`, examples),

    runExamples: (versionId: string) => t.post<PolicyExampleResult[]>(`/api/policies/versions/${versionId}/tests/run`),

    /** Has the document read again, optionally saying what to do differently */
    readAgain: (versionId: string, guidance?: string) => t.post<PolicyVersionView>(`/api/policies/versions/${versionId}/read-again`, { guidance }),

    /** URL of a version's PDF, for showing it beside the tables */
    documentUrl: (version: PolicyVersion) => t.url(`/api/files/${version.fileId}`)
  };
}

export type PoliciesApi = ReturnType<typeof policiesApi>;
