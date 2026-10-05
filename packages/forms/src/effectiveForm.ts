// Applies a form's rules to its schema for the current values: fields a rule hides leave the schema (so
// they are neither shown nor validated nor submitted), "required" rules add or remove requirements,
// "read-only" and "disabled" rules become display hints. Pure; the renderer calls it on every change.
import type { FormDefinition } from '@orchestration/client';
import { evaluateRules, type Rules } from './rules';

type Schema = Record<string, unknown>;

export interface EffectiveForm {
  schema: Schema;
  uiSchema: Record<string, unknown>;
  /** Fields a rule hides for these values */
  hidden: string[];
}

/** Rules of a field as the definition stores them */
export const rulesOf = (uiSchema: Record<string, unknown> | undefined, name: string): Rules | undefined => {
  const ui = uiSchema?.[name] as Record<string, unknown> | undefined;
  const rules = ui?.['ui:rules'];
  return rules && typeof rules === 'object' ? (rules as Rules) : undefined;
};

/** The scope rules see: case variables, then the values typed so far on top */
export function scopeOf(context: Record<string, unknown>, values: Record<string, unknown>): Record<string, unknown> {
  const scope: Record<string, unknown> = { ...context };
  Object.entries(values).forEach(([k, v]) => {
    if (v !== undefined) scope[k] = v;
  });
  return scope;
}

export function effectiveForm(form: FormDefinition, scope: Record<string, unknown>, keepHidden = false): EffectiveForm {
  const schema = form.schema as Schema;
  const properties = { ...((schema.properties as Record<string, Schema> | undefined) ?? {}) };
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  const uiSchema: Record<string, unknown> = { ...(form.uiSchema ?? {}) };
  const hidden: string[] = [];
  let changed = false;
  Object.keys(properties).forEach((name) => {
    const rules = rulesOf(form.uiSchema as Record<string, unknown>, name);
    if (!rules) return;
    const outcome = evaluateRules(rules, scope);
    if (!outcome.visible) {
      hidden.push(name);
      if (!keepHidden) {
        delete properties[name];
        required.delete(name);
        changed = true;
        return;
      }
    }
    if (outcome.required === true && !required.has(name)) {
      required.add(name);
      changed = true;
    } else if (outcome.required === false && required.has(name)) {
      required.delete(name);
      changed = true;
    }
    if (outcome.readOnly || outcome.disabled) {
      uiSchema[name] = { ...((uiSchema[name] as Record<string, unknown> | undefined) ?? {}), ...(outcome.readOnly ? { 'ui:readonly': true } : {}), ...(outcome.disabled ? { 'ui:disabled': true } : {}) };
    }
  });
  if (!changed) return { schema, uiSchema, hidden };
  const next: Schema = { ...schema, properties };
  if (required.size) next.required = [...required];
  else delete next.required;
  return { schema: next, uiSchema, hidden };
}

/** Values without those of hidden fields */
export function withoutHidden(values: Record<string, unknown>, hidden: string[]): Record<string, unknown> {
  if (!hidden.length) return values;
  const out = { ...values };
  hidden.forEach((name) => delete out[name]);
  return out;
}
