// Form layout: rows on a 12-column grid, sections, tabs and display blocks. Stored in the definition's
// uiSchema under "ui:layout" so it travels with the form and stays out of the JSON Schema. Version 1
// (a column count plus a flat list of fields with spans and section headings) is still read.
import type { Rules } from './rules';

export const GRID = 12;
/** Cells a row can hold before it gets too narrow to read */
export const MAX_CELLS = 4;

/** A data field of the schema placed in a row */
export interface FieldCell {
  field: string;
  span?: number;
}

/** Static text (Markdown; `{{variable}}` is replaced by the case value) */
export interface TextCell {
  text: string;
  span?: number;
}

/** A highlighted note */
export interface CalloutCell {
  callout: string;
  title?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  rules?: Rules;
  span?: number;
}

export interface DividerCell {
  divider: true;
  span?: number;
}

export interface SpacerCell {
  spacer: true;
  span?: number;
}

/** A link to another screen or system; label and URL may contain {{variable}} */
export interface LinkCell {
  link: string;
  href: string;
  /** Shown as a button instead of underlined text */
  button?: boolean;
  icon?: ActionIcon;
  rules?: Rules;
  span?: number;
}

export type ActionIcon = 'openInNew' | 'refresh' | 'download' | 'search' | 'check' | 'close' | 'info' | 'link' | 'upload' | 'play';
export type ActionKind = 'openLink' | 'callSource' | 'download' | 'appEvent';

/**
 * A button that does something without submitting the form: opens a link, calls a data source and writes
 * fields of the reply into form fields, downloads a file held in a variable, or tells the application
 * that embeds the form (an 'action' event it handles as it likes: open a screen, print, ...).
 */
export interface ActionCell {
  action: ActionKind;
  label: string;
  icon?: ActionIcon;
  /** appEvent: the event's name for the application (default: the label) */
  name?: string;
  /** openLink: URL template with {{variable}} */
  href?: string;
  /** callSource: the data source and how its parameters are filled (parameter -> field or variable, dotted paths allowed) */
  lookup?: string;
  params?: Record<string, string>;
  /** callSource: the text to search with (a field or variable) */
  query?: string;
  /** callSource: form field <- field of the reply's first entry (value, label, or any field of the record) */
  writes?: Record<string, string>;
  /** download: the variable holding the file (or list of files) */
  variable?: string;
  rules?: Rules;
  span?: number;
}

/** Read-only table of case variables, like the "Case details" block above a form */
export interface CaseDetailsCell {
  caseDetails: string[];
  title?: string;
  span?: number;
}

export type DisplayFormat = 'text' | 'amount' | 'percent' | 'date' | 'dateTime' | 'yesNo' | 'json';

/** One case variable shown read-only, formatted */
export interface DisplayCell {
  display: string;
  label?: string;
  format?: DisplayFormat;
  rules?: Rules;
  span?: number;
}

export type LayoutCell = FieldCell | TextCell | CalloutCell | DividerCell | SpacerCell | CaseDetailsCell | DisplayCell | LinkCell | ActionCell;

export interface RowBlock {
  row: LayoutCell[];
}

export interface SectionBlock {
  section: string;
  description?: string;
  collapsible?: boolean;
  collapsed?: boolean;
  rules?: Rules;
  blocks: LayoutBlock[];
}

export interface TabBlock {
  label: string;
  rules?: Rules;
  blocks: LayoutBlock[];
}

export interface TabsBlock {
  tabs: TabBlock[];
}

export type LayoutBlock = RowBlock | SectionBlock | TabsBlock;

export interface FormLayout {
  version: 2;
  blocks: LayoutBlock[];
}

export const isRow = (b: LayoutBlock): b is RowBlock => 'row' in b;
export const isSectionBlock = (b: LayoutBlock): b is SectionBlock => 'section' in b;
export const isTabs = (b: LayoutBlock): b is TabsBlock => 'tabs' in b;
export const isFieldCell = (c: LayoutCell): c is FieldCell => 'field' in c;

export const clampSpan = (n: unknown, fallback = GRID): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(1, Math.min(Math.round(n), GRID)) : fallback);

/** Width of a cell: as written, else an equal share of the row */
export const spanOf = (cell: LayoutCell, cellsInRow: number): number => clampSpan(cell.span, Math.max(1, Math.floor(GRID / Math.max(1, cellsInRow))));

// ---- version 1 ----------------------------------------------------------------------------------------

interface V1Field {
  field: string;
  span?: number;
}
interface V1Section {
  section: string;
  description?: string;
}
interface V1Layout {
  columns: number;
  items: (V1Field | V1Section)[];
}

export const MAX_COLUMNS = 4;
const clampColumns = (n: unknown): number => (typeof n === 'number' && n >= 1 ? Math.min(Math.floor(n), MAX_COLUMNS) : 1);

/** Lays v1 items into rows: fields fill a row until its columns are used; a section heading starts a section */
function fromV1(layout: V1Layout): FormLayout {
  const columns = clampColumns(layout.columns);
  const unit = GRID / columns;
  const blocks: LayoutBlock[] = [];
  let target = blocks;
  let row: LayoutCell[] | null = null;
  let used = 0;
  const flush = () => {
    if (row && row.length) target.push({ row });
    row = null;
    used = 0;
  };
  layout.items.forEach((item) => {
    if ('section' in item) {
      flush();
      const section: SectionBlock = { section: item.section, blocks: [] };
      if (item.description) section.description = item.description;
      blocks.push(section);
      target = section.blocks;
      return;
    }
    const cols = Math.max(1, Math.min(item.span ?? 1, columns));
    if (!row || used + cols > columns) {
      flush();
      row = [];
    }
    row.push({ field: item.field, span: cols * unit });
    used += cols;
  });
  flush();
  return { version: 2, blocks };
}

/** The layout of a definition, in version 2 form; null when it has none (one field per row then) */
export function layoutOf(uiSchema: Record<string, unknown> | undefined): FormLayout | null {
  const raw = uiSchema?.['ui:layout'] as Partial<FormLayout & V1Layout> | undefined;
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version === 2 && Array.isArray(raw.blocks)) return { version: 2, blocks: raw.blocks.filter(validBlock) };
  if (Array.isArray(raw.items)) return fromV1({ columns: raw.columns ?? 1, items: raw.items.filter((i) => i && typeof i === 'object' && ('field' in i || 'section' in i)) });
  return null;
}

function validBlock(b: unknown): b is LayoutBlock {
  if (!b || typeof b !== 'object') return false;
  const o = b as Record<string, unknown>;
  if (Array.isArray(o.row)) return true;
  if (typeof o.section === 'string' && Array.isArray(o.blocks)) return true;
  if (Array.isArray(o.tabs)) return true;
  return false;
}

/** Every field name a layout places, in reading order */
export function placedFields(blocks: LayoutBlock[]): string[] {
  const out: string[] = [];
  const walk = (list: LayoutBlock[]) =>
    list.forEach((b) => {
      if (isRow(b)) b.row.forEach((c) => isFieldCell(c) && out.push(c.field));
      else if (isSectionBlock(b)) walk(b.blocks);
      else b.tabs.forEach((t) => walk(t.blocks));
    });
  walk(blocks);
  return out;
}

/** How many cells the widest row has; screens use it to give wide forms more room */
export function widestRow(blocks: LayoutBlock[]): number {
  let max = 1;
  const walk = (list: LayoutBlock[]) =>
    list.forEach((b) => {
      if (isRow(b)) max = Math.max(max, b.row.filter((c) => !('spacer' in c) && !('divider' in c)).length);
      else if (isSectionBlock(b)) walk(b.blocks);
      else b.tabs.forEach((t) => walk(t.blocks));
    });
  walk(blocks);
  return Math.min(max, MAX_COLUMNS);
}

/** Columns a form needs on a large screen: the widest row; 1 when it has no layout */
export const columnsOf = (uiSchema: Record<string, unknown> | undefined): number => {
  const layout = layoutOf(uiSchema);
  return layout ? widestRow(layout.blocks) : 1;
};

/** Whether the form asks to be shown as a full page rather than a side panel */
export const opensAsPage = (uiSchema: Record<string, unknown> | undefined): boolean => uiSchema?.['ui:openAs'] === 'page';
