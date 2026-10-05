import { describe, expect, it } from 'vitest';
import { fillUrl } from './actions';

describe('links on a form', () => {
  it('fills {{variables}} into a URL, encoded, and refuses when something is missing', () => {
    const scope = { counterparty: { value: 'CL-100002', label: 'Alpenbank AG' }, caseReference: 'CR 42/A' };
    expect(fillUrl('https://crm.example.com/clients/{{counterparty.value}}?ref={{caseReference}}', scope)).toBe('https://crm.example.com/clients/CL-100002?ref=CR%2042%2FA');
    expect(fillUrl('https://crm.example.com/{{missing}}', scope)).toBeNull();
    expect(fillUrl('https://static.example.com/policy', scope)).toBe('https://static.example.com/policy');
  });
});
