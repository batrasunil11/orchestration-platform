// The form builder's model: a list of fields with business-level settings <-> the JSON Schema and UI
// schema the renderer uses. Pure so it is unit-tested against every bundled form.
import type { FormDefinition } from '../usecases/catalog';

import { clampColumns, isSection, layoutOf, type FormLayout, type LayoutItem } from './layout';

export type FieldType = 'text' | 'longText' | 'number' | 'date' | 'boolean' | 'select' | 'multiselect' | 'richText' | 'table' | 'section';

export const FIELD_TYPES: { value: FieldType; label: string; description: string }[] = [
  { value: 'text', label: 'Text', description: 'One line of text' },
  { value: 'longText', label: 'Long text', description: 'Several lines, for comments and reasons' },
  { value: 'number', label: 'Number', description: 'Amounts, counts, percentages' },
  { value: 'date', label: 'Date', description: 'A calendar date' },
  { value: 'boolean', label: 'Yes / no', description: 'A tick box' },
  { value: 'select', label: 'Choice', description: 'One option from a list (drop-down or radio buttons)' },
  { value: 'multiselect', label: 'Several choices', description: 'Any number of options from a list' },
  { value: 'richText', label: 'Rich text', description: 'Formatted text (rich text editor)' },
  { value: 'table', label: 'Table', description: 'Rows with columns, like a small spreadsheet' },
  { value: 'section', label: 'Section heading', description: 'A heading across the form that groups the fields after it' }
];

/** Controls that take the full width of the form by default */
export const WIDE_TYPES = new Set<FieldType>(['longText', 'richText', 'table', 'section']);

export interface FieldOption {
  value: string;
  label: string;
}

export interface ColumnSpec {
  name: string;
  label: string;
  type: 'text' | 'number';
}

export const DEFAULT_COLUMNS: ColumnSpec[] = [
  { name: 'item', label: 'Item', type: 'text' },
  { name: 'amount', label: 'Amount', type: 'number' }
];

export interface FieldSpec {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  help?: string;
  placeholder?: string;
  defaultValue?: string;
  options?: FieldOption[];
  /** Choice fields: radio buttons instead of a drop-down */
  radio?: boolean;
  min?: number;
  max?: number;
  /** Text fields: length limits and an optional pattern (regular expression) */
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  rows?: number;
  /** Several-choices fields: values ticked by default */
  defaultValues?: string[];
  /** Table fields: the columns of each row */
  columns?: ColumnSpec[];
  /** Columns the field spans on a large screen (1 = one column, form columns = full width) */
  span?: number;
  /** Show this field only when another field has a given value */
  showWhen?: { field: string; equals: string };
}

export interface FormSpec {
  key: string;
  title: string;
  processKey?: string;
  context: string[];
  /** Columns on large screens, 1 to 4 */
  columns?: number;
  fields: FieldSpec[];
}

export const isDataField = (f: FieldSpec) => f.type !== 'section';

/** Width of a field in columns: as set, else full width for wide controls and one column otherwise */
export const effectiveSpan = (f: FieldSpec, columns: number) => Math.max(1, Math.min(f.span ?? (WIDE_TYPES.has(f.type) ? columns : 1), columns));

type Schema = Record<string, unknown>;

/** "Reason for rejection" -> "reasonForRejection" */
export function fieldNameFrom(label: string): string {
  const words = label
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '';
  const name = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[A-Za-z_]/.test(name) ? name : `f${name}`;
}

export const isValidFieldName = (name: string) => /^[A-Za-z_][\w]*$/.test(name);

const optionsSchema = (options: FieldOption[] | undefined): Schema => {
  const list = options?.length ? options : [{ value: 'OPTION', label: 'Option' }];
  return list.every((o) => o.value === o.label) ? { enum: list.map((o) => o.value) } : { oneOf: list.map((o) => ({ const: o.value, title: o.label })) };
};

function fieldSchema(f: FieldSpec): Schema {
  const base: Schema = { title: f.label };
  const withDefault = (schema: Schema, convert: (v: string) => unknown) => {
    if (f.defaultValue !== undefined && f.defaultValue !== '') schema.default = convert(f.defaultValue);
    return schema;
  };
  switch (f.type) {
    case 'text':
    case 'longText': {
      const s: Schema = { type: 'string', ...base };
      if (f.minLength !== undefined) s.minLength = f.minLength;
      if (f.maxLength !== undefined) s.maxLength = f.maxLength;
      if (f.pattern) s.pattern = f.pattern;
      return withDefault(s, (v) => v);
    }
    case 'number': {
      const s: Schema = { type: 'number', ...base };
      if (f.min !== undefined) s.minimum = f.min;
      if (f.max !== undefined) s.maximum = f.max;
      return withDefault(s, Number);
    }
    case 'date':
      return withDefault({ type: 'string', format: 'date', ...base }, (v) => v);
    case 'boolean':
      return withDefault({ type: 'boolean', ...base }, (v) => v === 'true' || v === 'yes');
    case 'select':
      return withDefault({ type: 'string', ...base, ...optionsSchema(f.options) }, (v) => v);
    case 'multiselect': {
      const s: Schema = { type: 'array', ...base, uniqueItems: true, items: { type: 'string', ...optionsSchema(f.options) } };
      if (f.defaultValues?.length) s.default = f.defaultValues;
      return s;
    }
    case 'richText':
      return withDefault({ type: 'string', ...base }, (v) => v);
    case 'table': {
      const columns = f.columns?.length ? f.columns : DEFAULT_COLUMNS;
      return {
        type: 'array',
        ...base,
        items: { type: 'object', properties: Object.fromEntries(columns.map((c) => [c.name, { type: c.type === 'number' ? 'number' : 'string', title: c.label }])) }
      };
    }
    case 'section':
      return base; // never stored: sections live in the layout only
  }
}

function fieldUi(f: FieldSpec): Schema | null {
  const ui: Schema = {};
  if (f.type === 'longText') {
    ui['ui:widget'] = 'textarea';
    ui['ui:options'] = { rows: f.rows ?? 3 };
  }
  if (f.type === 'richText') ui['ui:widget'] = 'richText';
  if (f.type === 'table') ui['ui:field'] = 'grid';
  if (f.type === 'select' && f.radio) ui['ui:widget'] = 'radio';
  if (f.type === 'multiselect') ui['ui:widget'] = 'checkboxes';
  if (f.help) ui['ui:help'] = f.help;
  if (f.placeholder) ui['ui:placeholder'] = f.placeholder;
  return Object.keys(ui).length ? ui : null;
}

export function toDefinition(spec: FormSpec): FormDefinition {
  const properties: Record<string, Schema> = {};
  const required: string[] = [];
  const allOf: Schema[] = [];
  const uiSchema: Record<string, unknown> = {};
  const columns = clampColumns(spec.columns ?? 1);
  const dataFields = spec.fields.filter(isDataField);
  dataFields.forEach((f) => {
    const schema = fieldSchema(f);
    if (f.showWhen?.field && f.showWhen.field !== f.name) {
      allOf.push({
        if: { properties: { [f.showWhen.field]: { const: coerce(f.showWhen.equals) } }, required: [f.showWhen.field] },
        then: { properties: { [f.name]: schema }, ...(f.required ? { required: [f.name] } : {}) }
      });
    } else {
      properties[f.name] = schema;
      if (f.required) required.push(f.name);
    }
    const ui = fieldUi(f);
    if (ui) uiSchema[f.name] = ui;
  });
  const schema: Schema = { type: 'object', properties };
  if (required.length) schema.required = required;
  if (allOf.length) schema.allOf = allOf;
  if (allOf.length) uiSchema['ui:order'] = [...dataFields.map((f) => f.name), '*'];
  // The layout is written only when it says something: several columns, a section, or a wider field
  const items: LayoutItem[] = spec.fields.map((f) =>
    f.type === 'section'
      ? { section: f.label, ...(f.help ? { description: f.help } : {}) }
      : { field: f.name, ...(effectiveSpan(f, columns) > 1 ? { span: effectiveSpan(f, columns) } : {}) }
  );
  if (columns > 1 || items.some((i) => isSection(i) || (i as { span?: number }).span)) {
    uiSchema['ui:layout'] = { columns, items } satisfies FormLayout;
  }
  const definition: FormDefinition = { key: spec.key, title: spec.title, context: spec.context, schema, uiSchema };
  if (spec.processKey) definition.processKey = spec.processKey;
  return definition;
}

const coerce = (v: string): unknown => (v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);

function readOptions(s: Schema): FieldOption[] | undefined {
  if (Array.isArray(s.enum)) return (s.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) }));
  if (Array.isArray(s.oneOf)) {
    const options = (s.oneOf as Schema[]).map((o) => ('const' in o ? { value: String(o.const), label: String(o.title ?? o.const) } : null));
    return options.every((o) => o !== null) ? (options as FieldOption[]) : undefined;
  }
  return undefined;
}

function readField(name: string, s: Schema, ui: Schema | undefined, required: boolean): FieldSpec | null {
  const widget = ui?.['ui:widget'];
  const common: Omit<FieldSpec, 'type'> = {
    name,
    label: typeof s.title === 'string' ? s.title : name,
    required,
    help: typeof ui?.['ui:help'] === 'string' ? (ui['ui:help'] as string) : undefined,
    placeholder: typeof ui?.['ui:placeholder'] === 'string' ? (ui['ui:placeholder'] as string) : undefined,
    defaultValue: s.default === undefined ? undefined : String(s.default)
  };
  const known = new Set(['type', 'title', 'default', 'enum', 'oneOf', 'format', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'items', 'uniqueItems', 'description']);
  if (Object.keys(s).some((k) => !known.has(k))) return null;
  if (s.type === 'boolean') return { ...common, type: 'boolean' };
  if (s.type === 'number' || s.type === 'integer') {
    return { ...common, type: 'number', min: typeof s.minimum === 'number' ? s.minimum : undefined, max: typeof s.maximum === 'number' ? s.maximum : undefined };
  }
  if (s.type === 'string') {
    const options = readOptions(s);
    if (options) return { ...common, type: 'select', options, radio: widget === 'radio' };
    if (s.format === 'date') return { ...common, type: 'date' };
    const lengths = {
      minLength: typeof s.minLength === 'number' ? s.minLength : undefined,
      maxLength: typeof s.maxLength === 'number' ? s.maxLength : undefined,
      pattern: typeof s.pattern === 'string' ? s.pattern : undefined
    };
    if (widget === 'textarea') {
      const rows = (ui?.['ui:options'] as Schema | undefined)?.rows;
      return { ...common, ...lengths, type: 'longText', rows: typeof rows === 'number' ? rows : undefined };
    }
    if (widget === 'richText') return { ...common, type: 'richText' };
    if (widget && widget !== 'text') return null;
    return { ...common, ...lengths, type: 'text' };
  }
  if (s.type === 'array' && s.items && typeof s.items === 'object') {
    const items = s.items as Schema;
    const options = readOptions(items);
    if (options && items.type === 'string') {
      return { ...common, defaultValue: undefined, type: 'multiselect', options, defaultValues: Array.isArray(s.default) ? (s.default as unknown[]).map(String) : undefined };
    }
    if (items.type === 'object' && items.properties && typeof items.properties === 'object') {
      const columns: ColumnSpec[] = [];
      for (const [name, c] of Object.entries(items.properties as Record<string, Schema>)) {
        if (c.type !== 'string' && c.type !== 'number' && c.type !== 'integer') return null;
        columns.push({ name, label: typeof c.title === 'string' ? c.title : name, type: c.type === 'string' ? 'text' : 'number' });
      }
      return { ...common, defaultValue: undefined, type: 'table', columns };
    }
  }
  return null;
}

/** Reads a definition into builder fields; null when it uses constructs the builder does not offer (edit as JSON then). */
export function fromDefinition(def: FormDefinition): FormSpec | null {
  const schema = def.schema as Schema;
  if (schema.type !== 'object' || typeof schema.properties !== 'object') return null;
  const properties = schema.properties as Record<string, Schema>;
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  const uiSchema = (def.uiSchema ?? {}) as Record<string, unknown>;
  const allowedTop = new Set(['type', 'properties', 'required', 'allOf', 'title', 'description']);
  if (Object.keys(schema).some((k) => !allowedTop.has(k))) return null;
  if (Object.keys(uiSchema).some((k) => k.startsWith('ui:') && k !== 'ui:order' && k !== 'ui:layout')) return null;

  const fields: FieldSpec[] = [];
  for (const [name, s] of Object.entries(properties)) {
    const field = readField(name, s, uiSchema[name] as Schema | undefined, required.has(name));
    if (!field) return null;
    fields.push(field);
  }
  for (const block of (schema.allOf as Schema[] | undefined) ?? []) {
    const cond = (block.if as Schema | undefined)?.properties as Record<string, Schema> | undefined;
    const then = block.then as Schema | undefined;
    const thenProps = then?.properties as Record<string, Schema> | undefined;
    if (!cond || !thenProps || Object.keys(cond).length !== 1) return null;
    const [condField, condSchema] = Object.entries(cond)[0];
    if (!('const' in condSchema)) return null;
    const thenRequired = new Set(Array.isArray(then?.required) ? (then!.required as string[]) : []);
    for (const [name, s] of Object.entries(thenProps)) {
      const field = readField(name, s, uiSchema[name] as Schema | undefined, thenRequired.has(name));
      if (!field) return null;
      fields.push({ ...field, showWhen: { field: condField, equals: String(condSchema.const) } });
    }
  }
  const layout = layoutOf(uiSchema);
  if (layout) {
    // The layout gives the order, the widths and the section headings
    const byName = new Map(fields.map((f) => [f.name, f]));
    const placed = new Set<string>();
    const ordered: FieldSpec[] = [];
    let sections = 0;
    layout.items.forEach((item) => {
      if (isSection(item)) {
        sections += 1;
        ordered.push({ name: `section${sections}`, label: item.section, type: 'section', required: false, help: item.description, span: layout.columns });
      } else if (byName.has(item.field) && !placed.has(item.field)) {
        placed.add(item.field);
        ordered.push({ ...byName.get(item.field)!, span: Math.max(1, Math.min(item.span ?? 1, layout.columns)) });
      }
    });
    fields.filter((f) => !placed.has(f.name)).forEach((f) => ordered.push({ ...f, span: layout.columns }));
    return { key: def.key, title: def.title, processKey: def.processKey, context: def.context ?? [], columns: layout.columns, fields: ordered };
  }
  const order = Array.isArray(uiSchema['ui:order']) ? (uiSchema['ui:order'] as string[]) : null;
  if (order) fields.sort((a, b) => indexIn(order, a.name) - indexIn(order, b.name));
  return { key: def.key, title: def.title, processKey: def.processKey, context: def.context ?? [], columns: 1, fields };
}

const indexIn = (order: string[], name: string) => {
  const i = order.indexOf(name);
  return i === -1 ? order.indexOf('*') : i;
};

/** Plausible values for the read-only case details shown above the preview */
export function sampleContext(context: string[]): Record<string, unknown> {
  return Object.fromEntries(context.map((name) => [name, /amount|notional|score|volume|exposure|limit/i.test(name) ? 1250000 : /hit|required|repaired/i.test(name) ? true : `sample ${name}`]));
}
