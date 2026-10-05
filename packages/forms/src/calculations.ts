// Calculated fields: their FEEL expressions are evaluated against the case variables and the typed
// values on every change, and the results written back into the values so rules, totals and the
// submitted data all see them.
import type { FormDefinition } from '@orchestration/client';
import { evaluateFeel } from './rules';

export interface Calculation {
  name: string;
  expression: string;
  type: 'number' | 'string' | 'boolean';
}

export function calculationsOf(form: FormDefinition): Calculation[] {
  const ui = (form.uiSchema ?? {}) as Record<string, Record<string, unknown> | undefined>;
  const properties = ((form.schema as Record<string, unknown>).properties ?? {}) as Record<string, Record<string, unknown>>;
  return Object.entries(properties)
    .filter(([name]) => ui[name]?.['ui:widget'] === 'calculated')
    .map(([name, schema]) => ({
      name,
      expression: String((ui[name]?.['ui:options'] as Record<string, unknown> | undefined)?.expression ?? ''),
      type: schema.type === 'number' ? 'number' : schema.type === 'boolean' ? 'boolean' : 'string'
    }));
}

/** Values with every calculated field recomputed; the same object when nothing changed */
export function applyCalculations(calculations: Calculation[], values: Record<string, unknown>, scope: Record<string, unknown>): Record<string, unknown> {
  if (!calculations.length) return values;
  let out = values;
  const live = { ...scope };
  calculations.forEach((c) => {
    if (!c.expression.trim()) return;
    const { value } = evaluateFeel(c.expression, live);
    let result: unknown = value === null ? undefined : value;
    if (c.type === 'number' && typeof result !== 'number') result = typeof result === 'string' && result.trim() !== '' && Number.isFinite(Number(result)) ? Number(result) : undefined;
    if (c.type === 'string' && result !== undefined && typeof result !== 'string') result = typeof result === 'object' ? JSON.stringify(result) : String(result);
    if (c.type === 'boolean' && result !== undefined && typeof result !== 'boolean') result = Boolean(result);
    if (!Object.is(out[c.name], result)) {
      if (out === values) out = { ...values };
      if (result === undefined) delete out[c.name];
      else out[c.name] = result;
    }
    live[c.name] = result; // later calculations may build on earlier ones
  });
  return out;
}
