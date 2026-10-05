// What the renderer passes down to its layout template: the live values (for rules and text
// substitution) and, in the builder, the designer hooks that wrap every block and cell.
//
// Paths name a place in the layout by indices: [i] is the i-th block of the form, [i, j] the j-th block
// of section i, [i, k, j] the j-th block of tab k of tabs block i. A cell is its row's path plus an index.
import type { CSSProperties, ReactNode } from 'react';
import type { LayoutCell, SectionBlock, TabBlock, TabsBlock } from './layout';

export interface DesignerHooks {
  /** Wraps a cell of a row (selection outline, drag handle, resize handle, drop zones) */
  cell: (cell: LayoutCell, rowPath: number[], cellIndex: number, content: ReactNode, span: number) => ReactNode;
  /** A drop zone before the block at `index` of a container ([] = the form) */
  gap: (containerPath: number[], index: number) => ReactNode;
  /** Wraps a section or tabs block */
  block: (block: SectionBlock | TabsBlock, path: number[], content: ReactNode) => ReactNode;
  /** Wraps a row */
  row: (path: number[], content: ReactNode) => ReactNode;
  /** The label of a tab header */
  tabLabel: (tab: TabBlock, tabsPath: number[], tabIndex: number) => ReactNode;
  /** An "add tab" header */
  addTab: (tabsPath: number[]) => ReactNode;
  /** Design mode shows everything; what a rule would hide is dimmed */
  hiddenStyle: CSSProperties;
  /** Changes whenever the hooks do, so the form (which compares its context by value) re-renders */
  revision: number;
}

export interface PlatformFormContext {
  /** Case variables plus the values typed so far: the scope of rules and {{text}} */
  scope: Record<string, unknown>;
  /** Case variables only (for case details and read-only values) */
  caseData: Record<string, unknown>;
  /** Field names with validation errors, for the tab badges */
  errors?: Set<string>;
  designer?: DesignerHooks;
  /** Index of the open tab per tabs block (by path key), kept outside the template so it survives re-renders */
  openTabs: Record<string, number>;
  setOpenTab: (pathKey: string, index: number) => void;
  /** Decision buttons: set a field and submit in one go (absent in the designer) */
  decide?: (name: string, value: unknown) => void;
  /** Action buttons: write several fields at once without submitting (absent in the designer) */
  patch?: (values: Record<string, unknown>) => void;
  /** Action buttons of kind "Tell the application" and app components: raise an event to the host (absent in the designer) */
  emit?: (type: 'action' | 'component', name: string, payload?: unknown) => void;
  /** The app components the host registered, by name */
  components?: Record<string, unknown>;
  /** Who is filling the form in, for uploads and calls */
  user?: string;
}

export const pathKey = (path: number[]) => path.join('.');
