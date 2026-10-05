// "Set case data" in business language <-> the engine expression. Each kind is one shape of
// ${execution.setVariable('field', ...)}; anything the panel cannot read back is shown as a raw expression.
// The helper beans (dates, text, lists) live in the engine: engine-service .../expressions/ExpressionHelpers.java.

export type SetDataKind = 'value' | 'copy' | 'reference' | 'today' | 'now' | 'join' | 'append' | 'expression';

export interface SetData {
  /** The case data field written */
  name: string;
  kind: SetDataKind;
  /** value: the text/number/yes-no; copy: the field copied; append: the item appended (a field or a quoted text) */
  value?: string;
  /** reference: the prefix ("ONB-") */
  prefix?: string;
  /** join: the template with {{field}} placeholders */
  template?: string;
  /** expression: the raw expression as written */
  raw?: string;
}

export const SET_DATA_KINDS: { value: SetDataKind; label: string; hint: string }[] = [
  { value: 'value', label: 'A fixed value', hint: 'Text, a number or yes/no' },
  { value: 'copy', label: 'Copy from another field', hint: 'The current value of a field' },
  { value: 'reference', label: 'Generate a reference', hint: 'A prefix plus a short unique code from the case id, for example ONB-3F2A9C1B' },
  { value: 'join', label: 'Text with case values in it', hint: 'A sentence where {{field}} is filled from the case' },
  { value: 'today', label: "Today's date", hint: 'The date this step runs, as a date field' },
  { value: 'now', label: 'The time now', hint: 'Date and time this step runs' },
  { value: 'append', label: 'Append to a list', hint: 'Adds an item to a list field (starts the list the first time)' },
  { value: 'expression', label: 'An expression (advanced)', hint: 'Anything the engine understands: ${...}' }
];

const LITERAL = /^-?\d+(\.\d+)?$|^true$|^false$/;
const NAME = /^[A-Za-z_][\w.]*$/;

const unquote = (s: string) => s.replace(/\\'/g, "'");
const quote = (s: string) => `'${s.replace(/'/g, "\\'")}'`;

export function parseSetData(expression: string | undefined): SetData | null {
  if (!expression || !expression.trim()) return null;
  const m = /^\$\{\s*execution\.setVariable\(\s*'(\w+)'\s*,\s*([\s\S]+?)\s*\)\s*\}$/.exec(expression.trim());
  if (!m) return { name: '', kind: 'expression', raw: expression };
  const [, name, arg] = m;
  let r: RegExpExecArray | null;
  if ((r = /^'((?:[^'\\]|\\.)*)'$/.exec(arg))) return { name, kind: 'value', value: unquote(r[1]) };
  if (LITERAL.test(arg)) return { name, kind: 'value', value: arg };
  if (NAME.test(arg)) return { name, kind: 'copy', value: arg };
  if ((r = /^'((?:[^'\\]|\\.)*)'\.concat\(execution\.getProcessInstanceId\(\)\.substring\(0,\s*8\)\.toUpperCase\(\)\)$/.exec(arg))) return { name, kind: 'reference', prefix: unquote(r[1]) };
  if (/^dates\.today\(\)$/.test(arg)) return { name, kind: 'today' };
  if (/^dates\.now\(\)$/.test(arg)) return { name, kind: 'now' };
  if ((r = /^text\.fill\('((?:[^'\\]|\\.)*)',\s*execution\)$/.exec(arg))) return { name, kind: 'join', template: unquote(r[1]) };
  if ((r = /^lists\.append\(execution\.getVariable\('(\w+)'\),\s*([\s\S]+)\)$/.exec(arg)) && r[1] === name) {
    const item = r[2].trim();
    const q = /^'((?:[^'\\]|\\.)*)'$/.exec(item);
    return { name, kind: 'append', value: q ? quote(unquote(q[1])) : item };
  }
  return { name, kind: 'expression', raw: expression };
}

export function formatSetData(d: SetData): string {
  const set = (arg: string) => `\${execution.setVariable('${d.name.trim()}', ${arg})}`;
  switch (d.kind) {
    case 'value': {
      const v = (d.value ?? '').trim();
      return set(LITERAL.test(v) ? v : quote(v));
    }
    case 'copy':
      return set((d.value ?? '').trim());
    case 'reference':
      return set(`${quote(d.prefix ?? '')}.concat(execution.getProcessInstanceId().substring(0, 8).toUpperCase())`);
    case 'today':
      return set('dates.today()');
    case 'now':
      return set('dates.now()');
    case 'join':
      return set(`text.fill(${quote(d.template ?? '')}, execution)`);
    case 'append': {
      const item = (d.value ?? '').trim();
      // a field name is passed as is; anything else is text
      const arg = NAME.test(item) || /^'.*'$/.test(item) || LITERAL.test(item) ? item : quote(item);
      return set(`lists.append(execution.getVariable('${d.name.trim()}'), ${arg})`);
    }
    default:
      return d.raw ?? '';
  }
}

/** One line saying what the step does, for the panel and the catalogue */
export function describeSetData(d: SetData): string {
  switch (d.kind) {
    case 'value':
      return `Sets ${d.name} to ${d.value}`;
    case 'copy':
      return `Copies ${d.value} into ${d.name}`;
    case 'reference':
      return `Gives ${d.name} a reference like ${d.prefix ?? ''}3F2A9C1B`;
    case 'today':
      return `Sets ${d.name} to today's date`;
    case 'now':
      return `Sets ${d.name} to the current date and time`;
    case 'join':
      return `Sets ${d.name} to “${d.template ?? ''}”`;
    case 'append':
      return `Appends ${d.value} to the list ${d.name}`;
    default:
      return 'Runs an expression';
  }
}

/** Fields the expression reads (for the data catalogue): copy source, join placeholders, append item */
export function setDataReads(d: SetData): string[] {
  switch (d.kind) {
    case 'copy':
      return d.value ? [d.value.split('.')[0]] : [];
    case 'join':
      return [...(d.template ?? '').matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)].map((m) => m[1]);
    case 'append':
      return [d.name, ...(d.value && NAME.test(d.value) ? [d.value.split('.')[0]] : [])];
    default:
      return [];
  }
}
