// The form builder's model: a tree of rows, sections and tabs holding fields with business-level
// settings <-> the JSON Schema and UI schema the renderer uses. Pure so it is unit-tested against every
// bundled form.
import type { FormDefinition } from '../usecases/catalog';

import {
  GRID,
  clampSpan,
  type ActionCell,
  type ActionIcon,
  type ActionKind,
  type LinkCell,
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
} from '@orchestration/forms';
import { cleanRules, feelLiteral, hasRules, type Rules } from '@orchestration/forms';

export type DataFieldType =
  | 'text'
  | 'longText'
  | 'number'
  | 'amount'
  | 'percent'
  | 'date'
  | 'dateTime'
  | 'time'
  | 'boolean'
  | 'select'
  | 'multiselect'
  | 'autocomplete'
  | 'richText'
  | 'table'
  | 'dataGrid'
  | 'group'
  | 'tree'
  | 'decision'
  | 'calculated'
  | 'fileUpload'
  | 'appComponent';
export type DisplayType = 'display' | 'caseDetails' | 'textBlock' | 'callout' | 'divider' | 'spacer' | 'link' | 'actionButton';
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
  { value: 'number', label: 'Number', description: 'Counts, scores, quantities; can be shown as a slider', group: 'Inputs' },
  { value: 'amount', label: 'Amount', description: 'Money: thousands separators, two decimals, a currency', group: 'Inputs' },
  { value: 'percent', label: 'Percentage', description: 'A percentage, stored as the number shown (12.5 for 12.5 %)', group: 'Inputs' },
  { value: 'date', label: 'Date', description: 'A calendar date', group: 'Inputs' },
  { value: 'dateTime', label: 'Date & time', description: 'A date with a time of day', group: 'Inputs' },
  { value: 'time', label: 'Time', description: 'A time of day, for example a cut-off', group: 'Inputs' },
  { value: 'boolean', label: 'Yes / no', description: 'A tick box or a switch', group: 'Inputs' },
  { value: 'select', label: 'Choice', description: 'One option from a list: drop-down, radio buttons or buttons', group: 'Choices' },
  { value: 'multiselect', label: 'Several choices', description: 'Any number of options from a list (tick boxes)', group: 'Choices' },
  { value: 'autocomplete', label: 'Autocomplete', description: 'Type to search: a typed list, a case variable or a lookup (countries, counterparties, ...)', group: 'Choices' },
  { value: 'richText', label: 'Rich text', description: 'Formatted text (rich text editor)', group: 'Rich' },
  { value: 'table', label: 'Table', description: 'Rows with typed columns, add, edit and delete, totals', group: 'Rich' },
  { value: 'dataGrid', label: 'Data grid', description: 'For many rows: sort, filter, resize, edit in place (AG Grid)', group: 'Rich' },
  { value: 'group', label: 'Repeating group', description: 'A small form repeated for each item, for example each beneficial owner', group: 'Rich' },
  { value: 'tree', label: 'Tree', description: 'Pick from a hierarchy: desks and books, legal entities, accounts', group: 'Choices' },
  { value: 'decision', label: 'Decision buttons', description: 'Approve / Reject / ... buttons that set the decision and submit the form', group: 'Choices' },
  { value: 'calculated', label: 'Calculated', description: 'A value worked out from other fields with FEEL, for example sum(allocations.amount)', group: 'Rich' },
  { value: 'fileUpload', label: 'File upload', description: 'Attach one or several files (PDF, Excel, images); the case keeps a link to each', group: 'Rich' },
  { value: 'appComponent', label: 'App component', description: 'A component of the application that embeds the form (a chart, a document viewer, a client header), by name', group: 'Rich' },
  { value: 'display', label: 'Read-only value', description: 'A case variable shown formatted, not editable', group: 'Display' },
  { value: 'caseDetails', label: 'Case details', description: 'Several case variables as a read-only table', group: 'Display' },
  { value: 'textBlock', label: 'Text block', description: 'Explanatory text (Markdown); {{variable}} shows a case value', group: 'Display' },
  { value: 'callout', label: 'Note', description: 'A highlighted note: information, warning or error', group: 'Display' },
  { value: 'divider', label: 'Divider', description: 'A line across the row', group: 'Display' },
  { value: 'spacer', label: 'Spacer', description: 'Empty space in a row', group: 'Display' },
  { value: 'link', label: 'Link', description: 'A link to another screen or system; the URL can carry case values', group: 'Display' },
  { value: 'actionButton', label: 'Action button', description: 'Opens a link, calls a data source to fill fields, downloads a file, or tells the application; never submits', group: 'Display' },
  { value: 'section', label: 'Section', description: 'A titled group of rows, optionally collapsible', group: 'Layout' },
  { value: 'tabs', label: 'Tabs', description: 'Several pages of rows under tabs', group: 'Layout' }
];

/** Builder-facing names, also for the list and the badges */
export const FIELD_TYPES = PALETTE.filter((p) => p.value !== 'section' && p.value !== 'tabs') as (PaletteEntry & { value: FieldType })[];

export const typeLabel = (type: PaletteType) => PALETTE.find((p) => p.value === type)?.label ?? type;

const DATA_TYPES = new Set<FieldType>(['text', 'longText', 'number', 'amount', 'percent', 'date', 'dateTime', 'time', 'boolean', 'select', 'multiselect', 'autocomplete', 'richText', 'table', 'dataGrid', 'group', 'tree', 'decision', 'calculated', 'fileUpload', 'appComponent']);
export const isDataType = (type: FieldType): type is DataFieldType => DATA_TYPES.has(type);

/** Controls that take the full width of a row by default */
export const WIDE_TYPES = new Set<FieldType>(['longText', 'richText', 'table', 'dataGrid', 'group', 'decision', 'caseDetails', 'textBlock', 'callout', 'divider']);

export interface FieldOption {
  value: string;
  label: string;
  /** Decision buttons: the button colour; trees: the parent option */
  colour?: string;
  parent?: string;
}

export type ColumnType = 'text' | 'number' | 'amount' | 'date' | 'yesNo' | 'choice';

export interface ColumnSpec {
  name: string;
  label: string;
  type: ColumnType;
  /** Choice columns: the options, or a lookup to search */
  options?: FieldOption[];
  lookup?: string;
}

export const COLUMN_TYPES: ColumnType[] = ['text', 'number', 'amount', 'date', 'yesNo', 'choice'];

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
  /** Choice fields: a row of buttons instead of a drop-down */
  buttons?: boolean;
  /** Yes/no fields: a switch instead of a tick box */
  switch?: boolean;
  /** Number fields: a slider (needs minimum and maximum) */
  slider?: boolean;
  step?: number;
  /** Amount fields: ISO code, or {{variable}} for the case's currency */
  currency?: string;
  /** Amount and percentage fields */
  decimals?: number;
  /** Choice, autocomplete and tree: where the options come from */
  source?: 'options' | 'variable' | 'lookup';
  sourceVariable?: string;
  lookup?: string;
  /** Lookup parameter -> variable or field (dotted path) that fills it, for dependent lists */
  params?: Record<string, string>;
  /** Autocomplete: keep the whole record ({ value, label, ...fields }) instead of the value alone */
  storeRecord?: boolean;
  multiple?: boolean;
  freeSolo?: boolean;
  /** Trees: start with every branch open (default) */
  expandAll?: boolean;
  /** File upload: accepted types as the file dialog takes them (".pdf,.xlsx" or "application/pdf,image/*"), size limit */
  accept?: string;
  maxSizeMb?: number;
  /** App component: the name the application registers it under, its settings, whether it edits this field's value */
  component?: string;
  componentProps?: Record<string, string>;
  holdsValue?: boolean;
  height?: number;
  /** Calculated fields: the FEEL expression and what it yields */
  expression?: string;
  resultType?: 'number' | 'text' | 'yesNo';
  /** Tables: columns whose values are totalled under the table; row limits */
  totals?: string[];
  /** Repeating groups: what one item is called ("Beneficial owner") */
  itemLabel?: string;
  minRows?: number;
  maxRows?: number;
  min?: number;
  max?: number;
  /** Text fields: length limits and an optional pattern (regular expression) */
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  rows?: number;
  /** Several-choices fields: values ticked by default */
  defaultValues?: string[];
  /** Table and repeating group fields: the columns (sub-fields) of each row */
  columns?: ColumnSpec[];
  /** Width in grid units (1 to 12) */
  span: number;
  // Display cells
  /** Text and note: the content */
  text?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  /** Case details: the variables listed */
  variables?: string[];
  /** Read-only value: the variable shown; action button (download): the file variable */
  variable?: string;
  format?: DisplayFormat;
  /** Link and action button */
  href?: string;
  button?: boolean;
  icon?: ActionIcon;
  action?: ActionKind;
  /** Action button (tell the application): the event's name */
  eventName?: string;
  /** Action button calling a data source: field <- reply field; the lookup and params fields above are reused */
  writes?: Record<string, string>;
  query?: string;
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

/** JSON Schema of one column (sub-field) of a table or repeating group */
function columnSchema(c: ColumnSpec): Schema {
  const base: Schema = { title: c.label };
  switch (c.type) {
    case 'number':
    case 'amount':
      return { type: 'number', ...base };
    case 'date':
      return { type: 'string', format: 'date', ...base };
    case 'yesNo':
      return { type: 'boolean', ...base };
    case 'choice':
      return c.lookup || !c.options?.length ? { type: 'string', ...base } : { type: 'string', ...base, ...optionsSchema(c.options) };
    default:
      return { type: 'string', ...base };
  }
}

/** Display hints of the columns that the schema alone cannot say (amount formatting, lookups) */
function columnOptions(columns: ColumnSpec[]): Record<string, unknown> | undefined {
  const out: Record<string, { type?: string; lookup?: string }> = {};
  columns.forEach((c) => {
    if (c.type === 'amount') out[c.name] = { ...out[c.name], type: 'amount' };
    if (c.type === 'choice' && c.lookup) out[c.name] = { ...out[c.name], lookup: c.lookup };
  });
  return Object.keys(out).length ? out : undefined;
}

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
    case 'number':
    case 'amount':
    case 'percent': {
      const s: Schema = { type: 'number', ...base };
      if (f.min !== undefined) s.minimum = f.min;
      if (f.max !== undefined) s.maximum = f.max;
      return withDefault(s, Number);
    }
    case 'date':
      return withDefault({ type: 'string', format: 'date', ...base }, (v) => v);
    case 'dateTime':
      return withDefault({ type: 'string', format: 'date-time', ...base }, (v) => v);
    case 'time':
      return withDefault({ type: 'string', format: 'time', ...base }, (v) => v);
    case 'boolean':
      return withDefault({ type: 'boolean', ...base }, (v) => v === 'true' || v === 'yes');
    case 'select': {
      const typed = (f.source ?? 'options') === 'options' ? optionsSchema(f.options) : {};
      return withDefault({ type: 'string', ...base, ...typed }, (v) => v);
    }
    case 'multiselect': {
      const typed = (f.source ?? 'options') === 'options' ? optionsSchema(f.options) : {};
      const s: Schema = { type: 'array', ...base, uniqueItems: true, items: { type: 'string', ...typed } };
      if (f.defaultValues?.length) s.default = f.defaultValues;
      return s;
    }
    case 'autocomplete': {
      const typed = (f.source ?? 'options') === 'options' && !f.freeSolo ? optionsSchema(f.options) : {};
      const item: Schema = f.storeRecord ? { type: 'object' } : { type: 'string', ...typed };
      if (f.multiple) {
        const s: Schema = { type: 'array', ...base, uniqueItems: true, items: item };
        if (f.defaultValues?.length && !f.storeRecord) s.default = f.defaultValues;
        return s;
      }
      return f.storeRecord ? { ...item, ...base } : withDefault({ ...item, ...base }, (v) => v);
    }
    case 'richText':
      return withDefault({ type: 'string', ...base }, (v) => v);
    case 'decision':
      return { type: 'string', ...base, ...optionsSchema(f.options) };
    case 'tree': {
      const typed = (f.source ?? 'options') === 'options' ? optionsSchema(f.options) : {};
      if (f.multiple) return { type: 'array', ...base, uniqueItems: true, items: { type: 'string', ...typed } };
      return withDefault({ type: 'string', ...base, ...typed }, (v) => v);
    }
    case 'calculated':
      return { type: f.resultType === 'number' ? 'number' : f.resultType === 'yesNo' ? 'boolean' : 'string', ...base };
    case 'appComponent':
      // Any value: the component decides what it stores (nothing, when it only shows things)
      return { ...base };
    case 'fileUpload': {
      const file: Schema = { type: 'object', properties: { fileId: { type: 'string' }, name: { type: 'string' }, size: { type: 'number' }, contentType: { type: 'string' }, url: { type: 'string' } }, required: ['fileId', 'name'] };
      if (f.multiple) {
        const s: Schema = { type: 'array', ...base, items: file };
        if (f.minRows !== undefined) s.minItems = f.minRows;
        if (f.maxRows !== undefined) s.maxItems = f.maxRows;
        return s;
      }
      return { ...file, ...base };
    }
    case 'table':
    case 'dataGrid':
    case 'group': {
      const columns = f.columns?.length ? f.columns : DEFAULT_COLUMNS;
      const s: Schema = { type: 'array', ...base, items: { type: 'object', properties: Object.fromEntries(columns.map((c) => [c.name, columnSchema(c)])) } };
      if (f.minRows !== undefined) s.minItems = f.minRows;
      if (f.maxRows !== undefined) s.maxItems = f.maxRows;
      return s;
    }
    default:
      return base; // display cells are never stored in the schema
  }
}

/** Display hints that say where a choice control's options come from */
function sourceOptions(f: FieldSpec, options: Record<string, unknown>) {
  options.source = f.source ?? 'options';
  if (f.source === 'variable' && f.sourceVariable) options.variable = f.sourceVariable;
  if (f.source === 'lookup' && f.lookup) options.lookup = f.lookup;
  const params = Object.fromEntries(Object.entries(f.params ?? {}).filter(([, v]) => v && v.trim()));
  if (f.source === 'lookup' && Object.keys(params).length) options.params = params;
}

/** The source settings of a field read back from its display hints */
function readSource(options: Record<string, unknown>): Pick<FieldSpec, 'source' | 'sourceVariable' | 'lookup' | 'params'> {
  return {
    source: (options.source as FieldSpec['source']) ?? 'options',
    sourceVariable: typeof options.variable === 'string' ? options.variable : undefined,
    lookup: typeof options.lookup === 'string' ? options.lookup : undefined,
    params: options.params && typeof options.params === 'object' ? (options.params as Record<string, string>) : undefined
  };
}

function fieldUi(f: FieldSpec): Schema | null {
  const ui: Schema = {};
  const options: Record<string, unknown> = {};
  switch (f.type) {
    case 'longText':
      ui['ui:widget'] = 'textarea';
      options.rows = f.rows ?? 3;
      break;
    case 'richText':
      ui['ui:widget'] = 'richText';
      break;
    case 'number':
      if (f.slider) {
        ui['ui:widget'] = 'range';
        if (f.step !== undefined) options.step = f.step;
      }
      break;
    case 'amount':
      ui['ui:widget'] = 'amount';
      if (f.currency) options.currency = f.currency;
      if (f.decimals !== undefined) options.decimals = f.decimals;
      break;
    case 'percent':
      ui['ui:widget'] = 'percent';
      if (f.decimals !== undefined) options.decimals = f.decimals;
      break;
    case 'date':
      ui['ui:widget'] = 'date';
      break;
    case 'dateTime':
      ui['ui:widget'] = 'dateTime';
      break;
    case 'time':
      ui['ui:widget'] = 'time';
      break;
    case 'boolean':
      if (f.switch) ui['ui:widget'] = 'switch';
      break;
    case 'select':
      if ((f.source ?? 'options') !== 'options') {
        ui['ui:field'] = 'choice';
        sourceOptions(f, options);
        options.variant = f.radio ? 'radio' : 'dropdown';
      } else if (f.buttons) ui['ui:widget'] = 'toggleButtons';
      else if (f.radio) ui['ui:widget'] = 'radio';
      break;
    case 'multiselect':
      if ((f.source ?? 'options') !== 'options') {
        ui['ui:field'] = 'choice';
        sourceOptions(f, options);
        options.variant = 'checkboxes';
      } else ui['ui:widget'] = 'checkboxes';
      break;
    case 'autocomplete':
      ui['ui:field'] = 'autocomplete';
      sourceOptions(f, options);
      if (f.multiple) options.multiple = true;
      if (f.freeSolo) options.freeSolo = true;
      if (f.storeRecord) options.storeRecord = true;
      break;
    case 'fileUpload':
      ui['ui:field'] = 'fileUpload';
      if (f.multiple) options.multiple = true;
      if (f.accept) options.accept = f.accept;
      if (f.maxSizeMb !== undefined) options.maxSizeMb = f.maxSizeMb;
      if (f.help) options.hint = f.help;
      break;
    case 'appComponent':
      ui['ui:field'] = 'appComponent';
      if (f.component) options.component = f.component;
      if (f.componentProps && Object.keys(f.componentProps).length) options.props = f.componentProps;
      if (f.holdsValue) options.holdsValue = true;
      if (f.height !== undefined) options.height = f.height;
      break;
    case 'calculated':
      ui['ui:widget'] = 'calculated';
      ui['ui:readonly'] = true;
      options.expression = f.expression ?? '';
      if (f.format) options.format = f.format;
      break;
    case 'decision': {
      ui['ui:widget'] = 'decisionButtons';
      const colours = Object.fromEntries((f.options ?? []).filter((o) => o.colour).map((o) => [o.value, o.colour]));
      if (Object.keys(colours).length) options.colours = colours;
      break;
    }
    case 'tree': {
      ui['ui:field'] = 'tree';
      sourceOptions(f, options);
      if (f.multiple) options.multiple = true;
      if (f.expandAll === false) options.expandAll = false;
      const parents = Object.fromEntries((f.options ?? []).filter((o) => o.parent).map((o) => [o.value, o.parent]));
      if ((f.source ?? 'options') === 'options' && Object.keys(parents).length) options.parents = parents;
      break;
    }
    case 'table':
    case 'dataGrid':
    case 'group': {
      ui['ui:field'] = f.type === 'table' ? 'grid' : f.type === 'dataGrid' ? 'dataGrid' : 'repeating';
      const columns = columnOptions(f.columns?.length ? f.columns : DEFAULT_COLUMNS);
      if (columns) options.columns = columns;
      if (f.type !== 'group' && f.totals?.length) options.totals = f.totals;
      if (f.type === 'group' && f.itemLabel) options.itemLabel = f.itemLabel;
      break;
    }
  }
  if (f.help) ui['ui:help'] = f.help;
  if (f.placeholder) ui['ui:placeholder'] = f.placeholder;
  if (f.readOnly && f.type !== 'calculated') ui['ui:readonly'] = true;
  if (f.disabled) ui['ui:disabled'] = true;
  if (Object.keys(options).length) ui['ui:options'] = options;
  const rules = cleanRules(f.rules);
  if (rules) ui['ui:rules'] = rules;
  return Object.keys(ui).length ? ui : null;
}

function cellOf(f: FieldSpec): LayoutCell {
  const span = clampSpan(f.span);
  const withRules = (cell: CalloutCell | DisplayCell | LinkCell | ActionCell): LayoutCell => {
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
    case 'link':
      return withRules({ link: f.label || f.text || '', href: f.href ?? '', ...(f.button ? { button: true } : {}), ...(f.icon ? { icon: f.icon } : {}), span });
    case 'actionButton': {
      const a: ActionCell = { action: f.action ?? 'openLink', label: f.label || 'Action', span };
      if (f.icon) a.icon = f.icon;
      if (a.action === 'openLink' && f.href) a.href = f.href;
      if (a.action === 'callSource') {
        if (f.lookup) a.lookup = f.lookup;
        if (f.params && Object.keys(f.params).length) a.params = f.params;
        if (f.query) a.query = f.query;
        if (f.writes && Object.keys(f.writes).length) a.writes = f.writes;
      }
      if (a.action === 'download' && f.variable) a.variable = f.variable;
      if (a.action === 'appEvent' && f.eventName) a.name = f.eventName;
      return withRules(a);
    }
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

/** A column of a table or repeating group from its item schema and the table's display hints */
function readColumn(name: string, c: Schema, hints: Record<string, { type?: string; lookup?: string }> | undefined): ColumnSpec | null {
  const label = typeof c.title === 'string' ? c.title : name;
  const hint = hints?.[name];
  if (c.type === 'boolean') return { name, label, type: 'yesNo' };
  if (c.type === 'number' || c.type === 'integer') return { name, label, type: hint?.type === 'amount' ? 'amount' : 'number' };
  if (c.type === 'string') {
    if (c.format === 'date') return { name, label, type: 'date' };
    const options = readOptions(c);
    if (options) return { name, label, type: 'choice', options };
    if (hint?.lookup) return { name, label, type: 'choice', lookup: hint.lookup };
    return { name, label, type: 'text' };
  }
  return null;
}

function readField(name: string, s: Schema, ui: Schema | undefined, required: boolean): FieldSpec | null {
  const widget = ui?.['ui:widget'];
  const field = ui?.['ui:field'];
  const options = (ui?.['ui:options'] as Record<string, unknown> | undefined) ?? {};
  const common: Omit<FieldSpec, 'type'> = {
    id: nextId('f'),
    name,
    label: typeof s.title === 'string' ? s.title : name,
    required,
    span: GRID,
    help: typeof ui?.['ui:help'] === 'string' ? (ui['ui:help'] as string) : undefined,
    placeholder: typeof ui?.['ui:placeholder'] === 'string' ? (ui['ui:placeholder'] as string) : undefined,
    defaultValue: s.default === undefined ? undefined : String(s.default),
    readOnly: ui?.['ui:readonly'] === true && widget !== 'calculated' ? true : undefined,
    disabled: ui?.['ui:disabled'] === true ? true : undefined,
    rules: readRules(ui)
  };
  const knownUi = new Set(['ui:widget', 'ui:field', 'ui:options', 'ui:help', 'ui:placeholder', 'ui:readonly', 'ui:disabled', 'ui:rules']);
  if (ui && Object.keys(ui).some((k) => !knownUi.has(k))) return null;
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  // An app component's schema says nothing about its value; it is recognised before the generic checks
  if (field === 'appComponent') {
    const props = options.props && typeof options.props === 'object' ? Object.fromEntries(Object.entries(options.props as Record<string, unknown>).map(([k, v]) => [k, String(v)])) : undefined;
    return { ...common, type: 'appComponent', component: typeof options.component === 'string' ? options.component : undefined, componentProps: props, holdsValue: options.holdsValue === true || undefined, height: num(options.height), defaultValue: undefined };
  }
  // The file record is an object schema of its own; it is recognised before the generic checks
  if (field === 'fileUpload') {
    const multiple = s.type === 'array';
    return { ...common, type: 'fileUpload', multiple: multiple || undefined, accept: typeof options.accept === 'string' ? options.accept : undefined, maxSizeMb: num(options.maxSizeMb), minRows: multiple ? num(s.minItems) : undefined, maxRows: multiple ? num(s.maxItems) : undefined, defaultValue: undefined };
  }
  const known = new Set(['type', 'title', 'default', 'enum', 'oneOf', 'format', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'items', 'uniqueItems', 'description', 'minItems', 'maxItems']);
  if (Object.keys(s).some((k) => !known.has(k))) return null;
  if (widget === 'decisionButtons') {
    const colours = (options.colours ?? {}) as Record<string, string>;
    return { ...common, type: 'decision', options: (readOptions(s) ?? []).map((o) => (colours[o.value] ? { ...o, colour: colours[o.value] } : o)) };
  }
  if (field === 'tree') {
    const multiple = s.type === 'array';
    const inner = multiple ? ((s.items as Schema | undefined) ?? {}) : s;
    const parents = (options.parents ?? {}) as Record<string, string>;
    return {
      ...common,
      type: 'tree',
      multiple: multiple || undefined,
      ...readSource(options),
      expandAll: options.expandAll === false ? false : undefined,
      options: readOptions(inner)?.map((o) => (parents[o.value] ? { ...o, parent: parents[o.value] } : o)),
      defaultValue: multiple ? undefined : common.defaultValue
    };
  }
  if (widget === 'calculated') {
    return { ...common, type: 'calculated', expression: typeof options.expression === 'string' ? options.expression : '', resultType: s.type === 'number' ? 'number' : s.type === 'boolean' ? 'yesNo' : 'text', format: options.format as FieldSpec['format'] };
  }
  if (field === 'choice') {
    const multiple = s.type === 'array';
    const inner = multiple ? ((s.items as Schema | undefined) ?? {}) : s;
    if (inner.type !== 'string') return null;
    return {
      ...common,
      type: multiple ? 'multiselect' : 'select',
      ...readSource(options),
      radio: !multiple && options.variant === 'radio' ? true : undefined,
      options: readOptions(inner),
      defaultValue: multiple ? undefined : common.defaultValue,
      defaultValues: multiple && Array.isArray(s.default) ? (s.default as unknown[]).map(String) : undefined
    };
  }
  if (field === 'autocomplete') {
    const multiple = s.type === 'array';
    const inner = multiple ? ((s.items as Schema | undefined) ?? {}) : s;
    const storeRecord = inner.type === 'object' || options.storeRecord === true;
    return {
      ...common,
      type: 'autocomplete',
      multiple: multiple || undefined,
      ...readSource(options),
      freeSolo: options.freeSolo === true || undefined,
      storeRecord: storeRecord || undefined,
      options: storeRecord ? undefined : readOptions(inner),
      defaultValue: multiple || storeRecord ? undefined : common.defaultValue,
      defaultValues: multiple && !storeRecord && Array.isArray(s.default) ? (s.default as unknown[]).map(String) : undefined
    };
  }
  if (s.type === 'boolean') return { ...common, type: 'boolean', switch: widget === 'switch' || undefined };
  if (s.type === 'number' || s.type === 'integer') {
    const bounds = { min: num(s.minimum), max: num(s.maximum) };
    if (widget === 'amount') return { ...common, ...bounds, type: 'amount', currency: typeof options.currency === 'string' ? options.currency : undefined, decimals: num(options.decimals) };
    if (widget === 'percent') return { ...common, ...bounds, type: 'percent', decimals: num(options.decimals) };
    if (widget === 'range') return { ...common, ...bounds, type: 'number', slider: true, step: num(options.step) };
    if (widget && widget !== 'updown' && widget !== 'text') return null;
    return { ...common, ...bounds, type: 'number' };
  }
  if (s.type === 'string') {
    const choices = readOptions(s);
    if (choices) return { ...common, type: 'select', options: choices, radio: widget === 'radio' || undefined, buttons: widget === 'toggleButtons' || undefined };
    if (s.format === 'date') return { ...common, type: 'date' };
    if (s.format === 'date-time') return { ...common, type: 'dateTime' };
    if (s.format === 'time') return { ...common, type: 'time' };
    const lengths = { minLength: num(s.minLength), maxLength: num(s.maxLength), pattern: typeof s.pattern === 'string' ? s.pattern : undefined };
    if (widget === 'textarea') return { ...common, ...lengths, type: 'longText', rows: num(options.rows) };
    if (widget === 'richText') return { ...common, type: 'richText' };
    if (widget && widget !== 'text') return null;
    return { ...common, ...lengths, type: 'text' };
  }
  if (s.type === 'array' && s.items && typeof s.items === 'object') {
    const items = s.items as Schema;
    const choices = readOptions(items);
    if (choices && items.type === 'string') {
      return { ...common, defaultValue: undefined, type: 'multiselect', options: choices, defaultValues: Array.isArray(s.default) ? (s.default as unknown[]).map(String) : undefined };
    }
    if (items.type === 'object' && items.properties && typeof items.properties === 'object') {
      const hints = options.columns as Record<string, { type?: string; lookup?: string }> | undefined;
      const columns: ColumnSpec[] = [];
      for (const [colName, c] of Object.entries(items.properties as Record<string, Schema>)) {
        const column = readColumn(colName, c, hints);
        if (!column) return null;
        columns.push(column);
      }
      const totals = Array.isArray(options.totals) ? (options.totals as string[]) : undefined;
      return { ...common, defaultValue: undefined, type: field === 'repeating' ? 'group' : field === 'dataGrid' ? 'dataGrid' : 'table', columns, totals, itemLabel: typeof options.itemLabel === 'string' ? options.itemLabel : undefined, minRows: num(s.minItems), maxRows: num(s.maxItems) };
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
  if ('link' in cell) return { ...base, name: base.id, label: cell.link, type: 'link', href: cell.href, button: cell.button || undefined, icon: cell.icon, rules: cell.rules };
  if ('action' in cell) return { ...base, name: base.id, label: cell.label, type: 'actionButton', action: cell.action, icon: cell.icon, href: cell.href, lookup: cell.lookup, params: cell.params, query: cell.query, writes: cell.writes, variable: cell.variable, eventName: cell.name, rules: cell.rules };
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
  const sample = (name: string): unknown => {
    if (/currency/i.test(name)) return 'USD';
    if (/country/i.test(name)) return 'GB';
    if (/amount|notional|volume|exposure|limit|price/i.test(name)) return 1250000;
    if (/score|confidence/i.test(name)) return 0.82;
    if (/quantity|count/i.test(name)) return 1000;
    if (/hit|required|repaired|flag/i.test(name)) return true;
    if (/date|time/i.test(name)) return new Date().toISOString().slice(0, 10);
    if (/rating|band|level/i.test(name)) return 'MEDIUM';
    if (/status/i.test(name)) return 'OPEN';
    if (/reference|^.*Id$/.test(name)) return 'REF-10042';
    if (/name$/i.test(name)) return 'Northwind Capital Partners LP';
    if (/document|attachment|file|upload/i.test(name)) return [{ fileId: 'sample', name: 'Annual report 2025.pdf', size: 2_340_000, contentType: 'application/pdf', url: '#' }];
    if (/matches|headlines|details|summary/i.test(name)) return [];
    return `sample ${name}`;
  };
  return Object.fromEntries(names.map((name) => [name, sample(name)]));
}
