import { describe, expect, it } from 'vitest';
import { describeCondition, formatCondition, parseCondition } from './condition';

describe('path conditions', () => {
  it('reads the conditions used by the demo processes', () => {
    expect(parseCondition("${reviewLevel == 'AUTO'}")).toEqual({ variable: 'reviewLevel', operator: '==', value: 'AUTO' });
    expect(parseCondition('${matchStatus == "MATCHED"}')).toEqual({ variable: 'matchStatus', operator: '==', value: 'MATCHED' });
    expect(parseCondition('${autoRepair}')).toEqual({ variable: 'autoRepair', operator: 'isTrue', value: '' });
    expect(parseCondition('${!autoRepair}')).toEqual({ variable: 'autoRepair', operator: 'isFalse', value: '' });
    expect(parseCondition('${exposure >= 50000000}')).toEqual({ variable: 'exposure', operator: '>=', value: '50000000' });
    expect(parseCondition('${sanctionsHit == false}')).toEqual({ variable: 'sanctionsHit', operator: 'isFalse', value: '' });
  });

  it('leaves compound or unusual expressions to the advanced editor', () => {
    expect(parseCondition("${reviewLevel == 'SENIOR' && kycDecision == 'APPROVE'}")).toBeNull();
    expect(parseCondition('${a == b}')).toBeNull();
    expect(parseCondition('')).toBeNull();
  });

  it('writes expressions the engine accepts and round-trips them', () => {
    const cases = [
      { variable: 'riskRating', operator: '==' as const, value: 'HIGH' },
      { variable: 'notional', operator: '>' as const, value: '1000000' },
      { variable: 'eddRequired', operator: 'isTrue' as const, value: '' },
      { variable: 'pepHit', operator: 'isFalse' as const, value: '' }
    ];
    expect(formatCondition(cases[0])).toBe("${riskRating == 'HIGH'}");
    expect(formatCondition(cases[1])).toBe('${notional > 1000000}');
    expect(formatCondition(cases[2])).toBe('${eddRequired}');
    expect(formatCondition(cases[3])).toBe('${!pepHit}');
    cases.forEach((c) => expect(parseCondition(formatCondition(c))).toEqual(c));
    expect(formatCondition({ variable: 'note', operator: '==', value: "it's" })).toBe("${note == 'it\\'s'}");
  });

  it('describes conditions in words', () => {
    expect(describeCondition("${reviewLevel == 'AUTO'}")).toBe('reviewLevel equals AUTO');
    expect(describeCondition('${!autoRepair}')).toBe('autoRepair is no');
    expect(describeCondition('${a && b}')).toBe('${a && b}');
    expect(describeCondition(undefined)).toBe('no condition');
  });
});
