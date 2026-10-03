// The form builder's model: a tree of rows, sections and tabs holding fields with business-level
// settings <-> the JSON Schema and UI schema the renderer uses. Pure so it is unit-tested against every
// bundled form.
import type { FormDefinition } from '../usecases/catalog';

import {
  GRID,
  clampSpan,
  isFieldCell,
  isRow,
  isSectionBlock,
  layoutOf,
  spanOf,
  type CalloutCell,
  type DisplayCell,
  type DisplayFormat,
  type FormLayout,
  type LayoutBlock,
  type LayoutCell,
  type SectionBlock,
  type TabBlock
} from './layout';
import { cleanRules, feelLiteral, hasRules, type Rules } from './rules';

export type DataFieldType = 'text' | 'longText' | 'number' | 'date' | 'boolean' | 'select' | 'multiselect' | 'richText' | 'table';
export type DisplayType = 'display' | 'caseDetails' | 'textBlock' | 'callout' | 'divider' | 'spacer';
export type FieldType = DataFieldType | DisplayType;
export type ContainerType = 'section' | 'tabs';
export type PaletteType = FieldType | ContainerType;

export interface PaletteEntry {
  value: PaletteType;
  label: string;
  description: string;
  group: 'Inputs' | 'Choices' | 'Rich' | 'Display' | 'Layout';
}

export const PALETTE: PaletteEntry[] = [
  { value: 'text', label: 'Text', description: 'One line of text', group: 'Inputs' },
  { value: 'longText', label: 'Long text', description: 'Several lines, for comments and reasons', group: 'Inputs' },
  { value: 'number', label: 'Number', description: 'Amounts, counts, percentages', group: 'Inputs' },
  { value: 'date', label: 'Date', description: 'A calendar date', group: 'Inputs' },
  { value: 'boolean', label: 'Yes / no', description: 'A tick box', group: 'Inputs' },
  { value: 'select', label: 'Choice', description: 'One option from a list (drop-down or radio buttons)', group: 'Choices' },
  { value: 'multiselect', label: 'Several choices', description: 'Any number of options from a list', group: 'Choices' },
  { value: 'richText', label: 'Rich text', description: 'Formatted text (rich text editor)', group: 'Rich' },
  { value: 'table', label: 'Table', description: 'Rows with columns, add, edit and delete', group: 'Rich' },
  { value: 'display', label: 'Read-only value', description: 'A case variable shown formatted, not editable', group: 'Display' },
  { value: 'caseDetails', label: 'Case details', description: 'Several case variables as a read-only table', group: 'Display' },
  { value: 'textBlock', label: 'Text block', description: 'Explanatory text (Markdown); {{variable}} shows a case value', group: 'Display' },
  { value: 'callout', label: 'Note', description: 'A highlighted note: information, warning or error', group: 'Display' },
  { value: 'divider', label: 'Divider', description: 'A line across the row', group: 'Display' },
  { value: 'spacer', label: 'Spacer', description: 'Empty space in a row', group: 'Display' },
  { value: 'section', label: 'Section', description: 'A titled group of rows, optionally collapsible', group: 'Layout' },
  { value: 'tabs', label: 'Tabs', description: 'Several pages of rows under tabs', group: 'Layout' }
];

/** Builder-facing names, also for the list and the badges */
export const FIELD_TYPES = PALETTE.filter((p) => p.value !== 'section' && p.value !== 'tabs') as (PaletteEntry & { value: FieldType })[];

export const typeLabel = (type: PaletteType) => PALETTE.find((p) => p.value === type)?.label ?? type;

const DATA_TYPES = new Set<FieldType>(['text', 'longText', 'number', 'date', 'boolean', 'select', 'multiselect', 'richText', 'table']);
export const isDataType = (type: FieldType): type is DataFieldType => DATA_TYPES.has(type);

/** Controls that take the full width of a row by default */
export const WIDE_TYPES = new Set<FieldType>(['longText', 'richText', 'table', 'caseDetails', 'textBlock', 'callout', 'divider']);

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
  /** Builder-only identity (selection, drag and drop); not stored */
  id: string;
  /** Data fields: the case variable; display cells: an internal key */
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** Shown but not editable (always); see rules.readOnly for a condition */
  readOnly?: boolean;
  disabled?: boolean;
  /** FEEL conditions for visible / disabled / read-only / required */
  rules?: Rules;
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
  /** Width in grid units (1 to 12) */
  span: number;
  // Display cells
  /** Text and note: the content */
  text?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  /** Case details: the variables listed */
  variables?: string[];
  /** Read-only value: the variable shown */
  variable?: string;
  format?: DisplayFormat;
}

export interface RowSpec {
  kind: 'row';
  id: string;
  cells: FieldSpec[];
}

export interface SectionSpec {
  kind: 'section';
  id: string;
  title: string;
  description?: string;
  collapsible?: boolean;
  collapsed?: boolean;
  rules?: Rules;
  blocks: BlockSpec[];
}

export interface TabSpec {
  id: string;
  label: string;
  rules?: Rules;
  blocks: BlockSpec[];
}

export interface TabsSpec {
  kind: 'tabs';
  id: string;
  tabs: TabSpec[];
}

export type BlockSpec = RowSpec | SectionSpec | TabsSpec;

export interface FormSpec {
  key: string;
  title: string;
  processKey?: string;
  /** Case variables shown read-only above the whole form */
  context: string[];
  /** How a task shows it: in the side panel (default) or as a full page */
  openAs?: 'panel' | 'page';
  blocks: BlockSpec[];
}

let seq = 0;
/** A fresh builder id */
export const nextId = (prefix = 'n') => `${prefix}${++seq}`;

export const isDataField = (f: FieldSpec) => isDataType(f.type);

/** Width a new control of a type takes in an empty row */
export const defaultSpan = (type: FieldType) => (WIDE_TYPES.has(type) ? GRID : GRID / 2);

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

/** Every data field of a form in reading order */
export function allFields(blocks: BlockSpec[]): FieldSpec[] {
  const out: FieldSpec[] = [];
  const walk = (list: BlockSpec[]) =>
    list.forEach((b) => {
      if (b.kind === 'row') b.cells.forEach((c) => isDataField(c) && out.push(c));
      else if (b.kind === 'section') walk(b.blocks);
      else b.tabs.forEach((t) => walk(t.blocks));
    });
  walk(blocks);
  return out;
}

/** Every cell, data or display, in reading order */
export function allCells(blocks: BlockSpec[]): FieldSpec[] {
  const out: FieldSpec[] = [];
  const walk = (list: BlockSpec[]) =>
    list.forEach((b) => {
      if (b.kind === 'row') out.push(...b.cells);
      else if (b.kind === 'section') walk(b.blocks);
      else b.tabs.forEach((t) => walk(t.blocks));
    });
  walk(blocks);
  return out;
}

// ---- spec -> definition --------------------------------------------------------------------------------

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
    default:
      return base; // display cells are never stored in the schema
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
  if (f.readOnly) ui['ui:readonly'] = true;
  if (f.disabled) ui['ui:disabled'] = true;
  const rules = cleanRules(f.rules);
  if (rules) ui['ui:rules'] = rules;
  return Object.keys(ui).length ? ui : null;
}

function cellOf(f: FieldSpec): LayoutCell {
  const span = clampSpan(f.span);
  const withRules = (cell: CalloutCell | DisplayCell): LayoutCell => {
    const rules = cleanRules(f.rules);
    if (rules) cell.rules = rules;
    return cell;
  };
  switch (f.type) {
    case 'textBlock':
      return { text: f.text ?? '', span };
    case 'callout':
      return withRules({ callout: f.text ?? '', ...(f.label ? { title: f.label } : {}), ...(f.severity ? { severity: f.severity } : {}), span });
    case 'divider':
      return { divider: true, span };
    case 'spacer':
      return { spacer: true, span };
    case 'caseDetails':
      return { caseDetails: f.variables ?? [], ...(f.label ? { title: f.label } : {}), span };
    case 'display':
      return withRules({ display: f.variable ?? f.name, ...(f.label ? { label: f.label } : {}), ...(f.format ? { format: f.format } : {}), span });
    default:
      return { field: f.name, span };
  }
}

function blocksOf(blocks: BlockSpec[]): LayoutBlock[] {
  return blocks.map((b): LayoutBlock => {
    if (b.kind === 'row') return { row: b.cells.map(cellOf) };
    if (b.kind === 'section') {
      const section: SectionBlock = { section: b.title, blocks: blocksOf(b.blocks) };
      if (b.description) section.description = b.description;
      if (b.collapsible) section.collapsible = true;
      if (b.collapsible && b.collapsed) section.collapsed = true;
      const rules = cleanRules(b.rules);
      if (rules) section.rules = rules;
      return section;
    }
    return {
      tabs: b.tabs.map((t): TabBlock => {
        const tab: TabBlock = { label: t.label, blocks: blocksOf(t.blocks) };
        const rules = cleanRules(t.rules);
        if (rules) tab.rules = rules;
        return tab;
      })
    };
  });
}

export function toDefinition(spec: FormSpec): FormDefinition {
  const properties: Record<string, Schema> = {};
  const required: string[] = [];
  const uiSchema: Record<string, unknown> = {};
  allFields(spec.blocks).forEach((f) => {
    properties[f.name] = fieldSchema(f);
    if (f.required) required.push(f.name);
    const ui = fieldUi(f);
    if (ui) uiSchema[f.name] = ui;
  });
  const schema: Schema = { type: 'object', properties };
  if (required.length) schema.required = required;
  uiSchema['ui:layout'] = { version: 2, blocks: blocksOf(spec.blocks) } satisfies FormLayout;
  if (spec.openAs === 'page') uiSchema['ui:openAs'] = 'page';
  const definition: FormDefinition = { key: spec.key, title: spec.title, context: spec.context, schema, uiSchema };
  if (spec.processKey) definition.processKey = spec.processKey;
  return definition;
}

// ---- definition -> spec --------------------------------------------------------------------------------

function readOptions(s: Schema): FieldOption[] | undefined {
  if (Array.isArray(s.enum)) return (s.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) }));
  if (Array.isArray(s.oneOf)) {
    const options = (s.oneOf as Schema[]).map((o) => ('const' in o ? { value: String(o.const), label: String(o.title ?? o.const) } : null));
    return options.every((o) => o !== null) ? (options as FieldOption[]) : undefined;
  }
  return undefined;
}

const readRules = (ui: Schema | undefined): Rules | undefined => {
  const raw = ui?.['ui:rules'];
  if (!raw || typeof raw !== 'object') return undefined;
  const rules: Rules = {};
  (['visible', 'disabled', 'readOnly', 'required'] as const).forEach((r) => {
    const v = (raw as Record<string, unknown>)[r];
    if (typeof v === 'string' && v.trim()) rules[r] = v;
  });
  return hasRules(rules) ? rules : undefined;
};

function readField(name: string, s: Schema, ui: Schema | undefined, required: boolean): FieldSpec | null {
  const widget = ui?.['ui:widget'];
  const common: Omit<FieldSpec, 'type'> = {
    id: nextId('f'),
    name,
    label: typeof s.title === 'string' ? s.title : name,
    required,
    span: GRID,
    help: typeof ui?.['ui:help'] === 'string' ? (ui['ui:help'] as string) : undefined,
    placeholder: typeof ui?.['ui:placeholder'] === 'string' ? (ui['ui:placeholder'] as string) : undefined,
    defaultValue: s.default === undefined ? undefined : String(s.default),
    readOnly: ui?.['ui:readonly'] === true ? true : undefined,
    disabled: ui?.['ui:disabled'] === true ? true : undefined,
    rules: readRules(ui)
  };
  const knownUi = new Set(['ui:widget', 'ui:field', 'ui:options', 'ui:help', 'ui:placeholder', 'ui:readonly', 'ui:disabled', 'ui:rules']);
  if (ui && Object.keys(ui).some((k) => !knownUi.has(k))) return null;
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

const coerce = (v: string): unknown => (v === 'true' ? true : v === 'false' ? false : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);

/** A display cell of the layout as a builder cell */
function displayCell(cell: LayoutCell, span: number): FieldSpec | null {
  const base = { id: nextId('d'), required: false, span };
  if ('text' in cell) return { ...base, name: base.id, label: '', type: 'textBlock', text: cell.text };
  if ('callout' in cell) return { ...base, name: base.id, label: cell.title ?? '', type: 'callout', text: cell.callout, severity: cell.severity, rules: cell.rules };
  if ('divider' in cell) return { ...base, name: base.id, label: '', type: 'divider' };
  if ('spacer' in cell) return { ...base, name: base.id, label: '', type: 'spacer' };
  if ('caseDetails' in cell) return { ...base, name: base.id, label: cell.title ?? '', type: 'caseDetails', variables: cell.caseDetails };
  if ('display' in cell) return { ...base, name: base.id, label: cell.label ?? '', type: 'display', variable: cell.display, format: cell.format, rules: cell.rules };
  return null;
}

function readBlocks(blocks: LayoutBlock[], byName: Map<string, FieldSpec>, placed: Set<string>): BlockSpec[] {
  const out: BlockSpec[] = [];
  blocks.forEach((b) => {
    if (isRow(b)) {
      const cells: FieldSpec[] = [];
      b.row.forEach((c) => {
        const span = spanOf(c, b.row.length);
        if (isFieldCell(c)) {
          const field = byName.get(c.field);
          if (field && !placed.has(c.field)) {
            placed.add(c.field);
            cells.push({ ...field, span });
          }
        } else {
          const cell = displayCell(c, span);
          if (cell) cells.push(cell);
        }
      });
      if (cells.length) out.push({ kind: 'row', id: nextId('r'), cells });
    } else if (isSectionBlock(b)) {
      out.push({
        kind: 'section',
        id: nextId('s'),
        title: b.section,
        description: b.description,
        collapsible: b.collapsible || undefined,
        collapsed: b.collapsible && b.collapsed ? true : undefined,
        rules: b.rules && hasRules(b.rules) ? b.rules : undefined,
        blocks: readBlocks(b.blocks, byName, placed)
      });
    } else {
      out.push({
        kind: 'tabs',
        id: nextId('t'),
        tabs: b.tabs.map((t) => ({ id: nextId('tab'), label: t.label, rules: t.rules && hasRules(t.rules) ? t.rules : undefined, blocks: readBlocks(t.blocks, byName, placed) }))
      });
    }
  });
  return out;
}

/** Reads a definition into builder blocks; null when it uses constructs the builder does not offer (edit as JSON then). */
export function fromDefinition(def: FormDefinition): FormSpec | null {
  const schema = def.schema as Schema;
  if (schema.type !== 'object' || typeof schema.properties !== 'object') return null;
  const properties = schema.properties as Record<string, Schema>;
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  const uiSchema = (def.uiSchema ?? {}) as Record<string, unknown>;
  const allowedTop = new Set(['type', 'properties', 'required', 'allOf', 'title', 'description']);
  if (Object.keys(schema).some((k) => !allowedTop.has(k))) return null;
  if (Object.keys(uiSchema).some((k) => k.startsWith('ui:') && k !== 'ui:order' && k !== 'ui:layout' && k !== 'ui:openAs')) return null;

  const fields: FieldSpec[] = [];
  for (const [name, s] of Object.entries(properties)) {
    const field = readField(name, s, uiSchema[name] as Schema | undefined, required.has(name));
    if (!field) return null;
    fields.push(field);
  }
  // Conditional fields of older forms (allOf / if / then) become fields with a "visible" rule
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
      const literal = coerce(String(condSchema.const));
      fields.push({ ...field, rules: { ...field.rules, visible: `${condField} = ${typeof literal === 'string' ? feelLiteral(literal) : String(literal)}` } });
    }
  }

  const byName = new Map(fields.map((f) => [f.name, f]));
  const placed = new Set<string>();
  const layout = layoutOf(uiSchema);
  const blocks: BlockSpec[] = layout ? readBlocks(layout.blocks, byName, placed) : [];
  // Fields the layout does not place come after it, one per row, in ui:order when there is one
  const order = Array.isArray(uiSchema['ui:order']) ? (uiSchema['ui:order'] as string[]) : null;
  const rest = fields.filter((f) => !placed.has(f.name));
  if (order) rest.sort((a, b) => indexIn(order, a.name) - indexIn(order, b.name));
  rest.forEach((f) => blocks.push({ kind: 'row', id: nextId('r'), cells: [{ ...f, span: GRID }] }));
  const spec: FormSpec = { key: def.key, title: def.title, processKey: def.processKey, context: def.context ?? [], blocks };
  if (uiSchema['ui:openAs'] === 'page') spec.openAs = 'page';
  return spec;
}

const indexIn = (order: string[], name: string) => {
  const i = order.indexOf(name);
  return i === -1 ? order.indexOf('*') : i;
};

/** Plausible values for case variables shown in the preview */
export function sampleContext(names: string[]): Record<string, unknown> {
  return Object.fromEntries(names.map((name) => [name, /amount|notional|score|volume|exposure|limit/i.test(name) ? 1250000 : /hit|required|repaired/i.test(name) ? true : `sample ${name}`]));
}
