// Operations on the builder's block tree: find, insert, move, resize, remove. Pure and immutable so the
// designer can keep an undo history of specs.
import { GRID, MAX_CELLS } from '@orchestration/forms';
import { nextId, type BlockSpec, type FieldSpec, type RowSpec, type TabSpec } from './fieldModel';

/** Where something lands: a new row between blocks of a container, or a cell position in a row */
export type DropTarget =
  | { kind: 'between'; containerId: string | null; index: number }
  | { kind: 'inRow'; rowId: string; index: number };

export type Node = BlockSpec | FieldSpec | TabSpec;

export interface Found {
  node: Node;
  /** Blocks of the container holding the node's block (null container = the form itself) */
  containerId: string | null;
  /** For cells: the row */
  rowId?: string;
}

const isBlock = (n: Node): n is BlockSpec => 'kind' in n;
const isTab = (n: Node): n is TabSpec => !('kind' in n) && 'blocks' in n;

/** The blocks of a container by id (null = root); null when there is no such container */
export function containerBlocks(blocks: BlockSpec[], containerId: string | null): BlockSpec[] | null {
  if (containerId === null) return blocks;
  let found: BlockSpec[] | null = null;
  const walk = (list: BlockSpec[]) =>
    list.forEach((b) => {
      if (found) return;
      if (b.kind === 'section') {
        if (b.id === containerId) found = b.blocks;
        else walk(b.blocks);
      } else if (b.kind === 'tabs') {
        b.tabs.forEach((t) => {
          if (found) return;
          if (t.id === containerId) found = t.blocks;
          else walk(t.blocks);
        });
      }
    });
  walk(blocks);
  return found;
}

export function findNode(blocks: BlockSpec[], id: string): Found | null {
  let found: Found | null = null;
  const walk = (list: BlockSpec[], containerId: string | null) =>
    list.forEach((b) => {
      if (found) return;
      if (b.id === id) {
        found = { node: b, containerId };
        return;
      }
      if (b.kind === 'row') {
        b.cells.forEach((c) => {
          if (!found && c.id === id) found = { node: c, containerId, rowId: b.id };
        });
      } else if (b.kind === 'section') walk(b.blocks, b.id);
      else
        b.tabs.forEach((t) => {
          if (found) return;
          if (t.id === id) found = { node: t, containerId: b.id };
          else walk(t.blocks, t.id);
        });
    });
  walk(blocks, null);
  return found;
}

/** The ids of the containers (sections, tabs) a node sits in, outermost first */
export function pathTo(blocks: BlockSpec[], id: string): string[] {
  let path: string[] | null = null;
  const walk = (list: BlockSpec[], trail: string[]) =>
    list.forEach((b) => {
      if (path) return;
      if (b.id === id) {
        path = trail;
        return;
      }
      if (b.kind === 'row') {
        if (b.cells.some((c) => c.id === id)) path = trail;
      } else if (b.kind === 'section') walk(b.blocks, [...trail, b.id]);
      else
        b.tabs.forEach((t) => {
          if (path) return;
          if (t.id === id) path = [...trail, b.id];
          else walk(t.blocks, [...trail, b.id, t.id]);
        });
    });
  walk(blocks, []);
  return path ?? [];
}

const mapBlocks = (blocks: BlockSpec[], fn: (b: BlockSpec) => BlockSpec | null): BlockSpec[] =>
  blocks
    .map((b) => {
      const mapped = fn(b);
      if (!mapped) return null;
      if (mapped.kind === 'section') return { ...mapped, blocks: mapBlocks(mapped.blocks, fn) };
      if (mapped.kind === 'tabs') return { ...mapped, tabs: mapped.tabs.map((t) => ({ ...t, blocks: mapBlocks(t.blocks, fn) })) };
      return mapped;
    })
    .filter((b): b is BlockSpec => b !== null);

/** Replaces a cell by id */
export function updateCell(blocks: BlockSpec[], id: string, patch: Partial<FieldSpec> | ((cell: FieldSpec) => FieldSpec)): BlockSpec[] {
  return mapBlocks(blocks, (b) => (b.kind === 'row' && b.cells.some((c) => c.id === id) ? { ...b, cells: b.cells.map((c) => (c.id === id ? (typeof patch === 'function' ? patch(c) : { ...c, ...patch }) : c)) } : b));
}

/** Replaces a section, tabs block or tab by id */
export function updateBlock(blocks: BlockSpec[], id: string, patch: (node: BlockSpec | TabSpec) => BlockSpec | TabSpec): BlockSpec[] {
  return mapBlocks(blocks, (b) => {
    if (b.id === id) return patch(b) as BlockSpec;
    if (b.kind === 'tabs' && b.tabs.some((t) => t.id === id)) return { ...b, tabs: b.tabs.map((t) => (t.id === id ? (patch(t) as TabSpec) : t)) };
    return b;
  });
}

/** Removes a cell, row, section, tabs block or tab; rows left empty disappear */
export function removeNode(blocks: BlockSpec[], id: string): BlockSpec[] {
  return mapBlocks(blocks, (b) => {
    if (b.id === id) return null;
    if (b.kind === 'row') {
      const cells = b.cells.filter((c) => c.id !== id);
      return cells.length ? (cells.length === b.cells.length ? b : { ...b, cells }) : null;
    }
    if (b.kind === 'tabs') {
      const tabs = b.tabs.filter((t) => t.id !== id);
      if (tabs.length === b.tabs.length) return b;
      return tabs.length ? { ...b, tabs } : null;
    }
    return b;
  });
}

/** Spans of a row's cells with one cell added: the newcomer takes free space when there is enough, else all share equally */
export function fitSpans(cells: FieldSpec[], newcomer: FieldSpec, at: number): FieldSpec[] {
  const used = cells.reduce((sum, c) => sum + c.span, 0);
  const free = GRID - used;
  const list = [...cells];
  if (free >= 3) {
    list.splice(at, 0, { ...newcomer, span: Math.min(free, newcomer.span || free) });
    return list;
  }
  list.splice(at, 0, newcomer);
  const share = Math.floor(GRID / list.length);
  return list.map((c, i) => ({ ...c, span: share + (i < GRID - share * list.length ? 1 : 0) }));
}

function insertIntoContainer(blocks: BlockSpec[], containerId: string | null, index: number, block: BlockSpec): BlockSpec[] {
  if (containerId === null) {
    const list = [...blocks];
    list.splice(Math.max(0, Math.min(index, list.length)), 0, block);
    return list;
  }
  const place = (list: BlockSpec[]) => {
    const copy = [...list];
    copy.splice(Math.max(0, Math.min(index, copy.length)), 0, block);
    return copy;
  };
  return mapBlocks(blocks, (b) => {
    if (b.kind === 'section' && b.id === containerId) return { ...b, blocks: place(b.blocks) };
    if (b.kind === 'tabs' && b.tabs.some((t) => t.id === containerId)) return { ...b, tabs: b.tabs.map((t) => (t.id === containerId ? { ...t, blocks: place(t.blocks) } : t)) };
    return b;
  });
}

/** Puts a cell at a target: into a row, or as a new row between blocks */
export function insertCell(blocks: BlockSpec[], cell: FieldSpec, target: DropTarget): BlockSpec[] {
  if (target.kind === 'inRow') {
    return mapBlocks(blocks, (b) => (b.kind === 'row' && b.id === target.rowId ? { ...b, cells: fitSpans(b.cells, cell, target.index) } : b));
  }
  const row: RowSpec = { kind: 'row', id: nextId('r'), cells: [{ ...cell, span: GRID }] };
  return insertIntoContainer(blocks, target.containerId, target.index, row);
}

/** Puts a section or tabs block between blocks (never inside a row) */
export function insertBlock(blocks: BlockSpec[], block: BlockSpec, target: DropTarget): BlockSpec[] {
  if (target.kind === 'inRow') {
    const found = findNode(blocks, target.rowId);
    if (!found) return blocks;
    const list = containerBlocks(blocks, found.containerId) ?? blocks;
    const index = list.findIndex((b) => b.id === target.rowId) + 1;
    return insertIntoContainer(blocks, found.containerId, index, block);
  }
  return insertIntoContainer(blocks, target.containerId, target.index, block);
}

/** Whether a row can take one more cell */
export const rowHasRoom = (row: RowSpec) => row.cells.length < MAX_CELLS;

/** Moves a cell or block to a target; the target is re-found by neighbouring ids after the removal so indices stay right */
export function moveNode(blocks: BlockSpec[], id: string, target: DropTarget): BlockSpec[] {
  const found = findNode(blocks, id);
  if (!found || isTab(found.node)) return blocks;
  // A container cannot move into itself
  if (isBlock(found.node) && target.kind === 'between' && target.containerId !== null) {
    if (target.containerId === found.node.id || pathTo(blocks, target.containerId).includes(found.node.id)) return blocks;
  }
  if (target.kind === 'inRow' && target.rowId === found.rowId) {
    // Within the same row: reorder, spans unchanged
    const row = found.node;
    return mapBlocks(blocks, (b) => {
      if (b.kind !== 'row' || b.id !== target.rowId) return b;
      const from = b.cells.findIndex((c) => c.id === id);
      const cells = [...b.cells];
      const [cell] = cells.splice(from, 1);
      cells.splice(target.index > from ? target.index - 1 : target.index, 0, cell ?? (row as FieldSpec));
      return { ...b, cells };
    });
  }
  // Remember what the target sits next to, remove, then re-find the target
  let anchor: string | null = null;
  if (target.kind === 'between') {
    const list = containerBlocks(blocks, target.containerId) ?? [];
    anchor = list[target.index]?.id ?? null;
    if (anchor === id) anchor = list[target.index + 1]?.id ?? null;
  } else {
    const row = findNode(blocks, target.rowId)?.node as RowSpec | undefined;
    anchor = row?.cells[target.index]?.id ?? null;
  }
  const without = removeNode(blocks, id);
  let resolved: DropTarget = target;
  if (target.kind === 'between') {
    const list = containerBlocks(without, target.containerId);
    if (!list) return blocks;
    const index = anchor ? list.findIndex((b) => b.id === anchor) : list.length;
    resolved = { kind: 'between', containerId: target.containerId, index: index === -1 ? list.length : index };
  } else {
    const row = findNode(without, target.rowId)?.node as RowSpec | undefined;
    if (!row) {
      // The row vanished (it only held the moved cell): nothing to do
      return blocks;
    }
    const index = anchor ? row.cells.findIndex((c) => c.id === anchor) : row.cells.length;
    resolved = { kind: 'inRow', rowId: target.rowId, index: index === -1 ? row.cells.length : index };
  }
  if (isBlock(found.node)) {
    const node = found.node;
    if (node.kind === 'row' && resolved.kind === 'inRow') {
      // A whole row dropped into another row: its cells join that row when there is room
      const host = findNode(without, resolved.rowId)?.node as RowSpec;
      if (host.cells.length + node.cells.length > MAX_CELLS) return blocks;
      let result = without;
      node.cells.forEach((c, i) => {
        result = insertCell(result, c, { kind: 'inRow', rowId: resolved.rowId, index: (resolved as { index: number }).index + i });
      });
      return result;
    }
    return insertBlock(without, node, resolved);
  }
  return insertCell(without, found.node, resolved);
}

/** Changes a cell's width, keeping the row within the grid by shrinking the cell's right neighbour (or left, at the end) */
export function resizeCell(blocks: BlockSpec[], id: string, span: number): BlockSpec[] {
  return mapBlocks(blocks, (b) => {
    if (b.kind !== 'row') return b;
    const i = b.cells.findIndex((c) => c.id === id);
    if (i === -1) return b;
    const cells = b.cells.map((c) => ({ ...c }));
    const others = cells.reduce((sum, c, j) => sum + (j === i ? 0 : c.span), 0);
    const target = Math.max(1, Math.min(Math.round(span), GRID - (cells.length - 1)));
    let overflow = others + target - GRID;
    cells[i].span = target;
    // Take the excess from the neighbours, right first
    const order = [...cells.keys()].filter((j) => j !== i).sort((a, c) => (a > i ? -1 : 1) - (c > i ? -1 : 1) || Math.abs(a - i) - Math.abs(c - i));
    for (const j of order) {
      if (overflow <= 0) break;
      const give = Math.min(overflow, cells[j].span - 1);
      cells[j].span -= give;
      overflow -= give;
    }
    return { ...b, cells };
  });
}

/** Equal widths for the cells of a row */
export function distributeRow(blocks: BlockSpec[], rowId: string): BlockSpec[] {
  return mapBlocks(blocks, (b) => {
    if (b.kind !== 'row' || b.id !== rowId) return b;
    const share = Math.floor(GRID / b.cells.length);
    return { ...b, cells: b.cells.map((c, i) => ({ ...c, span: share + (i < GRID - share * b.cells.length ? 1 : 0) })) };
  });
}

/** Deep copy of a node with fresh ids (and, for data fields, a fresh name) */
export function cloneNode(node: BlockSpec | FieldSpec, rename: (name: string) => string): BlockSpec | FieldSpec {
  if (!('kind' in node)) return { ...node, id: nextId('f'), name: rename(node.name) };
  if (node.kind === 'row') return { ...node, id: nextId('r'), cells: node.cells.map((c) => cloneNode(c, rename) as FieldSpec) };
  if (node.kind === 'section') return { ...node, id: nextId('s'), blocks: node.blocks.map((b) => cloneNode(b, rename) as BlockSpec) };
  return { ...node, id: nextId('t'), tabs: node.tabs.map((t) => ({ ...t, id: nextId('tab'), blocks: t.blocks.map((b) => cloneNode(b, rename) as BlockSpec) })) };
}

/**
 * The node at a layout path (see formContext.ts): [i] a block, [i, j] a block in section i,
 * [i, k] tab k of tabs block i, [i, k, j] a block in that tab.
 */
export function nodeAtPath(blocks: BlockSpec[], path: number[]): BlockSpec | TabSpec | null {
  if (!path.length) return null;
  const descend = (node: BlockSpec | TabSpec, rest: number[]): BlockSpec | TabSpec | null => {
    if (!rest.length) return node;
    const [i, ...tail] = rest;
    const next: BlockSpec | TabSpec | undefined = !('kind' in node) ? node.blocks[i] : node.kind === 'tabs' ? node.tabs[i] : node.kind === 'section' ? node.blocks[i] : undefined;
    return next ? descend(next, tail) : null;
  };
  const first = blocks[path[0]];
  return first ? descend(first, path.slice(1)) : null;
}

/** The id of the container a path names: [] is the form (null), otherwise a section or a tab */
export function containerIdAt(blocks: BlockSpec[], path: number[]): string | null | undefined {
  if (!path.length) return null;
  const node = nodeAtPath(blocks, path);
  if (!node) return undefined;
  if (!('kind' in node)) return node.id; // a tab
  return node.kind === 'section' ? node.id : undefined;
}

export const cellAt = (blocks: BlockSpec[], rowPath: number[], index: number): FieldSpec | null => {
  const row = nodeAtPath(blocks, rowPath);
  return row && 'kind' in row && row.kind === 'row' ? (row.cells[index] ?? null) : null;
};

/** The block (row/section/tabs) a node belongs to, and that block's index in its container */
export function positionOf(blocks: BlockSpec[], id: string): { containerId: string | null; index: number; blockId: string } | null {
  const found = findNode(blocks, id);
  if (!found) return null;
  const blockId = found.rowId ?? (isTab(found.node) ? found.containerId! : found.node.id);
  const container = isTab(found.node) ? findNode(blocks, found.containerId!)?.containerId ?? null : found.containerId;
  const list = containerBlocks(blocks, container);
  if (!list) return null;
  return { containerId: container, index: list.findIndex((b) => b.id === blockId), blockId };
}
