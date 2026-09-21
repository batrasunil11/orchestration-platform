// Demo personas standing in for real users until login (Keycloak) arrives.
// Each maps to the candidate groups the engine assigns tasks to.

export interface Persona {
  id: string;
  name: string;
  role: string;
  groups: string[];
}

export const PERSONAS: Persona[] = [
  { id: 'rm', name: 'Dana', role: 'Relationship manager', groups: ['RELATIONSHIP_MANAGER'] },
  { id: 'analyst', name: 'Priya', role: 'KYC analyst', groups: ['KYC_ANALYST'] },
  { id: 'senior', name: 'Marcus', role: 'Senior KYC officer', groups: ['KYC_SENIOR', 'KYC_ANALYST'] },
  { id: 'director', name: 'Chen', role: 'Credit director', groups: ['DIRECTOR'] },
  { id: 'md', name: 'Aisha', role: 'Managing director', groups: ['MANAGING_DIRECTOR', 'DIRECTOR'] },
  { id: 'committee', name: 'Credit committee', role: 'Committee secretary', groups: ['CREDIT_COMMITTEE'] },
  { id: 'ops', name: 'Sam', role: 'Settlement operations', groups: ['OPS_SETTLEMENTS', 'OPS_SSI', 'OPS_CLIENT_SERVICE'] },
  { id: 'ops-supervisor', name: 'Lena', role: 'Operations supervisor', groups: ['OPS_SUPERVISOR', 'OPS_SETTLEMENTS', 'OPS_SSI', 'OPS_CLIENT_SERVICE'] },
  { id: 'everyone', name: 'All queues', role: 'Demo view of every queue', groups: [] }
];

export const ALL_GROUPS = [...new Set(PERSONAS.flatMap((p) => p.groups))];

export const groupLabel = (group: string) =>
  group
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
