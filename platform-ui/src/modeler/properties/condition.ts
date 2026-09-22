// Simple path conditions, built as "variable - operator - value", <-> the engine expression ${...}.
// Anything more complex stays an "advanced" expression the analyst can still see and edit as text.

export type Operator = '==' | '!=' | '>' | '>=' | '<' | '<=' | 'isTrue' | 'isFalse';

export interface SimpleCondition {
  variable: string;
  operator: Operator;
  /** Text, number or boolean as typed; quoting is added when the expression is written */
  value: string;
}

export const OPERATORS: { value: Operator; label: string; needsValue: boolean }[] = [
  { value: '==', label: 'equals', needsValue: true },
  { value: '!=', label: 'is not', needsValue: true },
  { value: '>', label: 'is greater than', needsValue: true },
  { value: '>=', label: 'is at least', needsValue: true },
  { value: '<', label: 'is less than', needsValue: true },
  { value: '<=', label: 'is at most', needsValue: true },
  { value: 'isTrue', label: 'is yes', needsValue: false },
  { value: 'isFalse', label: 'is no', needsValue: false }
];

const IDENT = '[A-Za-z_][\\w.]*';
const COMPARISON = new RegExp(`^\\$\\{\\s*(${IDENT})\\s*(==|!=|>=|<=|>|<)\\s*(.+?)\\s*\\}$`);
const BOOLEAN = new RegExp(`^\\$\\{\\s*(!?)\\s*(${IDENT})\\s*\\}$`);
const NUMBER = /^-?\d+(\.\d+)?$/;

function unquote(raw: string): string | null {
  const m = /^'((?:[^'\\]|\\.)*)'$|^"((?:[^"\\]|\\.)*)"$/.exec(raw);
  if (m) return (m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1');
  if (NUMBER.test(raw) || raw === 'true' || raw === 'false') return raw;
  return null; // a variable or a function call: keep it advanced
}

export function parseCondition(body: string | undefined | null): SimpleCondition | null {
  if (!body) return null;
  const text = body.trim();
  const b = BOOLEAN.exec(text);
  if (b) return { variable: b[2], operator: b[1] ? 'isFalse' : 'isTrue', value: '' };
  const c = COMPARISON.exec(text);
  if (!c) return null;
  const [, variable, operator, raw] = c;
  if ((operator === '==' || operator === '!=') && (raw === 'true' || raw === 'false')) {
    const yes = (raw === 'true') === (operator === '==');
    return { variable, operator: yes ? 'isTrue' : 'isFalse', value: '' };
  }
  const value = unquote(raw);
  if (value === null) return null;
  return { variable, operator: operator as Operator, value };
}

function literal(value: string): string {
  const v = value.trim();
  if (NUMBER.test(v) || v === 'true' || v === 'false') return v;
  return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function formatCondition({ variable, operator, value }: SimpleCondition): string {
  if (operator === 'isTrue') return `\${${variable}}`;
  if (operator === 'isFalse') return `\${!${variable}}`;
  return `\${${variable} ${operator} ${literal(value)}}`;
}

/** "riskRating equals HIGH" for lists and summaries */
export function describeCondition(body: string | undefined | null): string {
  const c = parseCondition(body);
  if (!c) return body ? body : 'no condition';
  const op = OPERATORS.find((o) => o.value === c.operator)!;
  return op.needsValue ? `${c.variable} ${op.label} ${c.value}` : `${c.variable} ${op.label}`;
}
