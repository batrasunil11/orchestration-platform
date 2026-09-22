// ISO 8601 durations (what BPMN timers and Flowable due dates use) <-> "2 minutes"

export type DurationUnit = 'seconds' | 'minutes' | 'hours' | 'days';

export interface Duration {
  amount: number;
  unit: DurationUnit;
}

export const DURATION_UNITS: DurationUnit[] = ['minutes', 'hours', 'days', 'seconds'];

const ISO = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/** Reads single-unit durations such as PT2M or P3D; anything else (mixed units, expressions) gives null. */
export function parseDuration(iso: string | undefined | null): Duration | null {
  if (!iso) return null;
  const m = ISO.exec(iso.trim());
  if (!m) return null;
  const parts: [string | undefined, DurationUnit][] = [
    [m[1], 'days'],
    [m[2], 'hours'],
    [m[3], 'minutes'],
    [m[4], 'seconds']
  ];
  const present = parts.filter(([v]) => v !== undefined);
  if (present.length !== 1) return null;
  const [value, unit] = present[0];
  return { amount: Number(value), unit };
}

export function formatDuration({ amount, unit }: Duration): string {
  const n = Math.max(0, Math.floor(amount));
  switch (unit) {
    case 'days':
      return `P${n}D`;
    case 'hours':
      return `PT${n}H`;
    case 'minutes':
      return `PT${n}M`;
    default:
      return `PT${n}S`;
  }
}

/** "2 minutes", or the raw text when it is not a simple duration (for example an expression). */
export function describeDuration(iso: string | undefined | null): string {
  if (!iso) return 'not set';
  const d = parseDuration(iso);
  if (!d) return iso;
  const unit = d.amount === 1 ? d.unit.slice(0, -1) : d.unit;
  return `${d.amount} ${unit}`;
}
