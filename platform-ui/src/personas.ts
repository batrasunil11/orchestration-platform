// Demo personas standing in for real users until login (Keycloak) arrives.
// Each maps to the candidate groups the engine assigns tasks to.

export interface Persona {
  id: string;
  name: string;
  role: string;
  groups: string[];
  /** May suspend, cancel, reassign and move cases in the case monitor */
  supervisor?: boolean;
  /** What they may change in the platform (from the directory) */
  authoring?: 'viewer' | 'rules' | 'author' | 'admin';
}

export const PERSONAS: Persona[] = [
  { id: 'rm', name: 'Dana', role: 'Relationship manager', groups: ['RELATIONSHIP_MANAGER'] },
  { id: 'analyst', name: 'Priya', role: 'KYC analyst', groups: ['KYC_ANALYST'] },
  { id: 'senior', name: 'Marcus', role: 'Senior KYC officer', groups: ['KYC_SENIOR', 'KYC_ANALYST'], supervisor: true },
  { id: 'credit-analyst', name: 'Omar', role: 'Credit analyst', groups: ['CREDIT_ANALYST'] },
  { id: 'director', name: 'Chen', role: 'Credit director', groups: ['DIRECTOR', 'CREDIT_ANALYST'] },
  { id: 'md', name: 'Aisha', role: 'Managing director', groups: ['MANAGING_DIRECTOR', 'DIRECTOR'], supervisor: true },
  { id: 'committee', name: 'Credit committee', role: 'Committee secretary', groups: ['CREDIT_COMMITTEE'] },
  { id: 'ops', name: 'Sam', role: 'Settlement operations', groups: ['OPS_SETTLEMENTS', 'OPS_SSI', 'OPS_CLIENT_SERVICE'] },
  { id: 'ops-supervisor', name: 'Lena', role: 'Operations supervisor', groups: ['OPS_SUPERVISOR', 'OPS_SETTLEMENTS', 'OPS_SSI', 'OPS_CLIENT_SERVICE'], supervisor: true },
  { id: 'everyone', name: 'All queues', role: 'Demo view of every queue', groups: [], supervisor: true }
];

/** Whether the persona may work a task that sits in the given queues (or is assigned to them) */
export const canWork = (persona: Persona, queues: string[], assignee: string | null) =>
  persona.groups.length === 0 || assignee === persona.id || queues.some((q) => persona.groups.includes(q));

export const ALL_GROUPS = [...new Set(PERSONAS.flatMap((p) => p.groups))];

export { groupLabel } from '@orchestration/client';
