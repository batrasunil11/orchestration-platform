// Form rules: when a field, section, tab or block is visible, disabled, read-only or required. Each rule
// is a FEEL expression (the language of the rules tables and the path conditions) evaluated in the
// browser against the case variables and the values typed so far. Stored in the form definition as
// `"ui:rules"` on a field and `rules` on a layout block. Pure, so the builder and the renderer share it.
import { evaluate } from 'feelin';

export type RuleName = 'visible' | 'disabled' | 'readOnly' | 'required';

export const RULE_NAMES: RuleName[] = ['visible', 'disabled', 'readOnly', 'required'];

/** A FEEL expression per rule; absent means the default (shown, enabled, editable, as the schema says) */
export type Rules = Partial<Record<RuleName, string>>;

export interface RuleOutcome {
  visible: boolean;
  disabled: boolean;
  readOnly: boolean;
  /** undefined when there is no rule: the schema decides */
  required: boolean | undefined;
}

export const NO_RULES: RuleOutcome = { visible: true, disabled: false, readOnly: false, required: undefined };

/** Evaluates a FEEL expression; null when it cannot be read or a variable is missing in a way that breaks it */
export function evaluateFeel(expression: string, scope: Record<string, unknown>): { value: unknown; error?: string } {
  try {
    const { value, warnings } = evaluate(expression, scope);
    // Data that is not there yet is not a mistake in the expression: counterparty.internalRating is empty until a
    // counterparty is picked. The value is null then (the result shows "nothing", rules do not apply).
    // Arithmetic or a comparison with an empty value (null + null) is the same: nothing yet, not a mistake.
    const fatal = warnings.find((w) => !['NO_VARIABLE_FOUND', 'NO_PROPERTY_FOUND', 'NO_CONTEXT_ENTRY_FOUND'].includes(w.type) && !(w.type === 'INVALID_TYPE' && /'null'/.test(w.message)));
    return fatal ? { value, error: fatal.message } : { value };
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Truthiness of a rule: only an explicit true counts, so a missing variable hides, disables or locks nothing by accident */
export const ruleIsTrue = (expression: string | undefined, scope: Record<string, unknown>): boolean | undefined => {
  if (expression === undefined || expression.trim() === '') return undefined;
  return evaluateFeel(expression, scope).value === true;
};

export function evaluateRules(rules: Rules | undefined, scope: Record<string, unknown>): RuleOutcome {
  if (!rules) return NO_RULES;
  return {
    visible: ruleIsTrue(rules.visible, scope) ?? true,
    disabled: ruleIsTrue(rules.disabled, scope) ?? false,
    readOnly: ruleIsTrue(rules.readOnly, scope) ?? false,
    required: ruleIsTrue(rules.required, scope)
  };
}

export const hasRules = (rules: Rules | undefined): rules is Rules => Boolean(rules && RULE_NAMES.some((r) => rules[r] && rules[r]!.trim() !== ''));

/** Drops empty rules; undefined when nothing is left */
export function cleanRules(rules: Rules | undefined): Rules | undefined {
  if (!rules) return undefined;
  const out: Rules = {};
  RULE_NAMES.forEach((r) => {
    const v = rules[r]?.trim();
    if (v) out[r] = v;
  });
  return Object.keys(out).length ? out : undefined;
}

/** Problems in a set of rules, for the builder: [rule, message] */
export function ruleErrors(rules: Rules | undefined, scope: Record<string, unknown>): [RuleName, string][] {
  const out: [RuleName, string][] = [];
  RULE_NAMES.forEach((r) => {
    const expression = rules?.[r];
    if (!expression) return;
    const { error } = evaluateFeel(expression, scope);
    if (error) out.push([r, error]);
  });
  return out;
}

// ---- Simple conditions: "variable · operator · value", joined with and/or, <-> FEEL text --------------

export type FeelOperator = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'isTrue' | 'isFalse' | 'isEmpty' | 'notEmpty' | 'in';

export interface Clause {
  variable: string;
  operator: FeelOperator;
  /** Text, number or boolean as typed; for "in", a comma-separated list */
  value: string;
}

export interface SimpleRule {
  join: 'and' | 'or';
  clauses: Clause[];
}

export const FEEL_OPERATORS: { value: FeelOperator; label: string; needsValue: boolean }[] = [
  { value: '=', label: 'equals', needsValue: true },
  { value: '!=', label: 'is not', needsValue: true },
  { value: 'in', label: 'is one of', needsValue: true },
  { value: '>', label: 'is greater than', needsValue: true },
  { value: '>=', label: 'is at least', needsValue: true },
  { value: '<', label: 'is less than', needsValue: true },
  { value: '<=', label: 'is at most', needsValue: true },
  { value: 'isTrue', label: 'is yes', needsValue: false },
  { value: 'isFalse', label: 'is no', needsValue: false },
  { value: 'notEmpty', label: 'has a value', needsValue: false },
  { value: 'isEmpty', label: 'is empty', needsValue: false }
];

const NUMBER = /^-?\d+(\.\d+)?$/;
const IDENT = '[A-Za-z_][\\w]*(?:\\.[A-Za-z_][\\w]*)*';

export function feelLiteral(value: string): string {
  const v = value.trim();
  if (NUMBER.test(v) || v === 'true' || v === 'false' || v === 'null') return v;
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function unliteral(raw: string): string | null {
  const m = /^"((?:[^"\\]|\\.)*)"$/.exec(raw.trim());
  if (m) return m[1].replace(/\\(["\\])/g, '$1');
  const v = raw.trim();
  if (NUMBER.test(v) || v === 'true' || v === 'false') return v;
  return null;
}

export function formatClause({ variable, operator, value }: Clause): string {
  switch (operator) {
    case 'isTrue':
      return `${variable} = true`;
    case 'isFalse':
      return `${variable} = false`;
    case 'isEmpty':
      return `${variable} = null`;
    case 'notEmpty':
      return `${variable} != null`;
    case 'in':
      return `${variable} in [${value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(feelLiteral)
        .join(', ')}]`;
    default:
      return `${variable} ${operator} ${feelLiteral(value)}`;
  }
}

export function formatSimpleRule(rule: SimpleRule): string {
  const parts = rule.clauses.filter((c) => c.variable.trim()).map(formatClause);
  return parts.length > 1 ? parts.map((p) => `(${p})`).join(` ${rule.join} `) : (parts[0] ?? '');
}

const CLAUSE = new RegExp(`^(${IDENT})\\s*(=|!=|>=|<=|>|<)\\s*(.+)$`);
const IN_CLAUSE = new RegExp(`^(${IDENT})\\s+in\\s+\\[(.*)\\]$`);

export function parseClause(text: string): Clause | null {
  const t = text.trim().replace(/^\((.*)\)$/, '$1').trim();
  const inm = IN_CLAUSE.exec(t);
  if (inm) {
    const items = splitTop(inm[2], ',').map(unliteral);
    if (items.some((i) => i === null)) return null;
    return { variable: inm[1], operator: 'in', value: (items as string[]).join(', ') };
  }
  const m = CLAUSE.exec(t);
  if (!m) return null;
  const [, variable, op, raw] = m;
  const v = raw.trim();
  if (op === '=' && v === 'true') return { variable, operator: 'isTrue', value: '' };
  if (op === '=' && v === 'false') return { variable, operator: 'isFalse', value: '' };
  if (op === '=' && v === 'null') return { variable, operator: 'isEmpty', value: '' };
  if (op === '!=' && v === 'null') return { variable, operator: 'notEmpty', value: '' };
  const value = unliteral(v);
  if (value === null) return null;
  return { variable, operator: op as FeelOperator, value };
}

/** Splits on a separator outside quotes and brackets */
function splitTop(text: string, separator: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      current += ch;
      if (ch === '\\' && i + 1 < text.length) current += text[++i];
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && text.startsWith(separator, i)) {
      out.push(current);
      current = '';
      i += separator.length - 1;
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Reads a FEEL expression into clauses when it has that shape; null when it is anything else (keep it as advanced text) */
export function parseSimpleRule(expression: string | undefined): SimpleRule | null {
  if (!expression || !expression.trim()) return null;
  const text = expression.trim();
  for (const join of ['and', 'or'] as const) {
    const parts = splitTop(text, ` ${join} `);
    if (parts.length > 1 && !parts.some((p) => / and | or /.test(p.replace(/"[^"]*"/g, '""')))) {
      const clauses = parts.map(parseClause);
      if (clauses.every((c) => c !== null)) return { join, clauses: clauses as Clause[] };
      return null;
    }
  }
  const single = parseClause(text);
  return single ? { join: 'and', clauses: [single] } : null;
}

/** Variable names an expression refers to, best effort (identifiers that are not FEEL keywords or functions) */
export function referencedVariables(expression: string | undefined): string[] {
  if (!expression) return [];
  const keywords = new Set(['and', 'or', 'not', 'in', 'true', 'false', 'null', 'if', 'then', 'else', 'for', 'return', 'some', 'every', 'satisfies', 'between', 'instance', 'of', 'function', 'external']);
  const names = new Set<string>();
  const stripped = expression.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  for (const m of stripped.matchAll(/(?<![\w.])([A-Za-z_][\w]*)(\s*\()?/g)) {
    if (m[2] || keywords.has(m[1])) continue; // a function call, a keyword or a path segment
    names.add(m[1]);
  }
  return [...names];
}
