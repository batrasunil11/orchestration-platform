import { describe, expect, it } from 'vitest';
import { evaluateFeel, evaluateRules, formatSimpleRule, parseSimpleRule, referencedVariables, ruleErrors } from './rules';

describe('form rules (FEEL)', () => {
  it('evaluates visible / disabled / read-only / required against case data and typed values', () => {
    const scope = { riskRating: 'HIGH', sanctionsHit: false, amount: 2_000_000, decision: 'REJECT' };
    expect(evaluateRules({ visible: 'decision = "REJECT"', required: 'amount > 1000000' }, scope)).toEqual({ visible: true, disabled: false, readOnly: false, required: true });
    expect(evaluateRules({ visible: 'sanctionsHit', disabled: 'riskRating in ["HIGH", "MEDIUM"]' }, scope)).toMatchObject({ visible: false, disabled: true });
    // A missing variable or a broken expression never hides or locks anything by accident
    expect(evaluateRules({ visible: 'noSuchThing = "x"', readOnly: 'amount > > 1' }, scope)).toMatchObject({ visible: false, readOnly: false });
    expect(evaluateRules({ disabled: 'noSuchThing = "x"' }, scope).disabled).toBe(false);
    expect(evaluateRules(undefined, scope).required).toBeUndefined();
    expect(ruleErrors({ visible: 'amount > > 1' }, scope)).toHaveLength(1);
    expect(ruleErrors({ visible: 'amount > 1' }, scope)).toHaveLength(0);
  });

  it('round-trips simple conditions as FEEL text', () => {
    const rule = { join: 'and' as const, clauses: [{ variable: 'decision', operator: '=' as const, value: 'REJECT' }, { variable: 'amount', operator: '>' as const, value: '1000000' }] };
    const text = formatSimpleRule(rule);
    expect(text).toBe('(decision = "REJECT") and (amount > 1000000)');
    expect(parseSimpleRule(text)).toEqual(rule);
    expect(formatSimpleRule({ join: 'or', clauses: [{ variable: 'flag', operator: 'isTrue', value: '' }] })).toBe('flag = true');
    expect(parseSimpleRule('flag = true')).toEqual({ join: 'and', clauses: [{ variable: 'flag', operator: 'isTrue', value: '' }] });
    expect(parseSimpleRule('country in ["US", "GB"]')).toEqual({ join: 'and', clauses: [{ variable: 'country', operator: 'in', value: 'US, GB' }] });
    expect(parseSimpleRule('reason != null')).toEqual({ join: 'and', clauses: [{ variable: 'reason', operator: 'notEmpty', value: '' }] });
    expect(parseSimpleRule('a = "x, y" or b = 2')).toEqual({ join: 'or', clauses: [{ variable: 'a', operator: '=', value: 'x, y' }, { variable: 'b', operator: '=', value: '2' }] });
    // Mixed and/or, functions and arithmetic stay advanced
    expect(parseSimpleRule('(a = 1 and b = 2) or c = 3')).toBeNull();
    expect(parseSimpleRule('sum(rows.amount) > 10')).toBeNull();
    expect(parseSimpleRule('amount * rate > 10')).toBeNull();
  });

  it('lists the variables an expression refers to', () => {
    expect(referencedVariables('(decision = "REJECT") and (sum(rows.amount) > limit)')).toEqual(['decision', 'rows', 'limit']);
    expect(referencedVariables('not(flag) or country in ["US"]')).toEqual(['flag', 'country']);
  });
});

describe('data that is not there yet', () => {
  it('reads a path through an empty record as nothing, not as an error', () => {
    expect(evaluateFeel('counterparty.internalRating', { counterparty: null })).toEqual({ value: null });
    expect(evaluateFeel('counterparty.internalRating', {})).toEqual({ value: null });
    expect(evaluateFeel('counterparty.internalRating', { counterparty: { value: 'CL-1' } })).toEqual({ value: null });
    expect(evaluateFeel('counterparty.internalRating', { counterparty: { internalRating: 'AA' } })).toEqual({ value: 'AA' });
    expect(evaluateFeel('currentExposure + requestedAmount', {})).toEqual({ value: null });
    expect(evaluateFeel('currentExposure + requestedAmount', { currentExposure: 8, requestedAmount: 3 })).toEqual({ value: 11 });
    // a real mistake is still reported
    expect(evaluateFeel('amount > > 1', { amount: 1 }).error).toBeDefined();
  });
});
