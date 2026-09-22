import { describe, expect, it } from 'vitest';
import { describeDuration, formatDuration, parseDuration } from './duration';

describe('durations', () => {
  it('reads and writes single-unit ISO durations', () => {
    expect(parseDuration('PT2M')).toEqual({ amount: 2, unit: 'minutes' });
    expect(parseDuration('PT90S')).toEqual({ amount: 90, unit: 'seconds' });
    expect(parseDuration('PT4H')).toEqual({ amount: 4, unit: 'hours' });
    expect(parseDuration('P3D')).toEqual({ amount: 3, unit: 'days' });
    expect(formatDuration({ amount: 2, unit: 'minutes' })).toBe('PT2M');
    expect(formatDuration({ amount: 3, unit: 'days' })).toBe('P3D');
  });

  it('refuses mixed units and expressions so the panel falls back to the raw text', () => {
    expect(parseDuration('PT1H30M')).toBeNull();
    expect(parseDuration('${dueIn}')).toBeNull();
    expect(parseDuration('')).toBeNull();
  });

  it('describes durations in words', () => {
    expect(describeDuration('PT1M')).toBe('1 minute');
    expect(describeDuration('P2D')).toBe('2 days');
    expect(describeDuration('${x}')).toBe('${x}');
    expect(describeDuration(undefined)).toBe('not set');
  });
});
