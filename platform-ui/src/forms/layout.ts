// Form layout: how many columns a form has on a large screen and how each field spans them. Stored in
// the definition's uiSchema under "ui:layout" so it travels with the form and stays out of the schema.

export interface FieldPlacement {
  field: string;
  /** Columns the field spans on a large screen; clamped to the form's columns; default 1 */
  span?: number;
}

export interface SectionPlacement {
  section: string;
  description?: string;
}

export type LayoutItem = FieldPlacement | SectionPlacement;

export interface FormLayout {
  /** Columns on large (lg, xl) screens: 1 to 4. Medium screens get at most 2, small screens 1. */
  columns: number;
  items: LayoutItem[];
}

export const MAX_COLUMNS = 4;

export const isSection = (item: LayoutItem): item is SectionPlacement => 'section' in item;

export function layoutOf(uiSchema: Record<string, unknown> | undefined): FormLayout | null {
  const layout = uiSchema?.['ui:layout'] as Partial<FormLayout> | undefined;
  if (!layout || typeof layout !== 'object' || !Array.isArray(layout.items)) return null;
  const columns = clampColumns(layout.columns);
  return { columns, items: layout.items.filter((i) => i && typeof i === 'object' && ('field' in i || 'section' in i)) };
}

export const clampColumns = (n: unknown): number => (typeof n === 'number' && n >= 1 ? Math.min(Math.floor(n), MAX_COLUMNS) : 1);

/** Columns a form uses on a large screen; 1 when it has no layout */
export const columnsOf = (uiSchema: Record<string, unknown> | undefined): number => layoutOf(uiSchema)?.columns ?? 1;
