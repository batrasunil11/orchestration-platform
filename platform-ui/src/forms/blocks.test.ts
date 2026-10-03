import { describe, expect, it } from 'vitest';
import { findNode, insertBlock, insertCell, moveNode, removeNode, resizeCell, updateCell } from './blocks';
import { nextId, type BlockSpec, type FieldSpec, type RowSpec, type SectionSpec } from './fieldModel';

const cell = (name: string, span = 12): FieldSpec => ({ id: `c-${name}`, name, label: name, type: 'text', required: false, span });
const row = (id: string, ...cells: FieldSpec[]): RowSpec => ({ kind: 'row', id, cells });
const names = (blocks: BlockSpec[]): string[] =>
  blocks.map((b) => (b.kind === 'row' ? b.cells.map((c) => `${c.name}:${c.span}`).join(',') : b.kind === 'section' ? `section[${names(b.blocks).join(' | ')}]` : `tabs[${b.tabs.map((t) => names(t.blocks).join(' | ')).join(' / ')}]`));

describe('block tree operations', () => {
  const base: BlockSpec[] = [row('r1', cell('a')), row('r2', cell('b', 6), cell('c', 6)), { kind: 'section', id: 's1', title: 'S', blocks: [row('r3', cell('d'))] }];

  it('finds nodes with their container and row', () => {
    expect(findNode(base, 'c-d')).toMatchObject({ containerId: 's1', rowId: 'r3' });
    expect(findNode(base, 'r2')).toMatchObject({ containerId: null });
    expect(findNode(base, 'nope')).toBeNull();
  });

  it('inserts a cell as a new row or into a row, sharing the width', () => {
    expect(names(insertCell(base, cell('x'), { kind: 'between', containerId: null, index: 1 }))).toEqual(['a:12', 'x:12', 'b:6,c:6', 'section[d:12]']);
    expect(names(insertCell(base, cell('x'), { kind: 'between', containerId: 's1', index: 0 }))).toEqual(['a:12', 'b:6,c:6', 'section[x:12 | d:12]']);
    // A full row shares equally; a row with space gives the free space to the newcomer
    expect(names(insertCell(base, cell('x'), { kind: 'inRow', rowId: 'r2', index: 1 }))).toEqual(['a:12', 'b:4,x:4,c:4', 'section[d:12]']);
    const spacious = [row('r', cell('a', 4), cell('b', 4))];
    expect(names(insertCell(spacious, cell('x', 6), { kind: 'inRow', rowId: 'r', index: 2 }))).toEqual(['a:4,b:4,x:4']);
  });

  it('removes cells, dropping rows left empty', () => {
    expect(names(removeNode(base, 'c-a'))).toEqual(['b:6,c:6', 'section[d:12]']);
    expect(names(removeNode(base, 'c-b'))).toEqual(['a:12', 'c:6', 'section[d:12]']);
    expect(names(removeNode(base, 's1'))).toEqual(['a:12', 'b:6,c:6']);
  });

  it('moves a cell between rows and keeps the target right after the removal shifts indices', () => {
    // a moves to after c in r2: r1 disappears, r2 is now first
    expect(names(moveNode(base, 'c-a', { kind: 'inRow', rowId: 'r2', index: 2 }))).toEqual(['b:4,c:4,a:4', 'section[d:12]']);
    // d moves between r1 and r2: the section is left empty but stays
    expect(names(moveNode(base, 'c-d', { kind: 'between', containerId: null, index: 1 }))).toEqual(['a:12', 'd:12', 'b:6,c:6', 'section[]']);
    // c moves to a new row after its own row: index points past r2, which still exists
    expect(names(moveNode(base, 'c-c', { kind: 'between', containerId: null, index: 2 }))).toEqual(['a:12', 'b:6', 'c:12', 'section[d:12]']);
    // b moves to a new row before r2 (its own row); a's row is unaffected
    expect(names(moveNode(base, 'c-b', { kind: 'between', containerId: null, index: 1 }))).toEqual(['a:12', 'b:12', 'c:6', 'section[d:12]']);
    // Reorder within a row
    expect(names(moveNode(base, 'c-c', { kind: 'inRow', rowId: 'r2', index: 0 }))).toEqual(['a:12', 'c:6,b:6', 'section[d:12]']);
    // A whole section moves to the top
    expect(names(moveNode(base, 's1', { kind: 'between', containerId: null, index: 0 }))).toEqual(['section[d:12]', 'a:12', 'b:6,c:6']);
    // A section cannot move into itself
    expect(moveNode(base, 's1', { kind: 'between', containerId: 's1', index: 0 })).toBe(base);
  });

  it('resizes a cell at the expense of its neighbours and never beyond the grid', () => {
    expect(names(resizeCell(base, 'c-b', 9))).toEqual(['a:12', 'b:9,c:3', 'section[d:12]']);
    expect(names(resizeCell(base, 'c-b', 20))).toEqual(['a:12', 'b:11,c:1', 'section[d:12]']);
    expect(names(resizeCell(base, 'c-c', 2))).toEqual(['a:12', 'b:6,c:2', 'section[d:12]']);
    const three = [row('r', cell('a', 4), cell('b', 4), cell('c', 4))];
    expect(names(resizeCell(three, 'c-b', 8))).toEqual(['a:3,b:8,c:1']);
  });

  it('updates cells and inserts containers', () => {
    expect((findNode(updateCell(base, 'c-d', { label: 'Dee' }), 'c-d')!.node as FieldSpec).label).toBe('Dee');
    const section: SectionSpec = { kind: 'section', id: nextId('s'), title: 'New', blocks: [] };
    expect(names(insertBlock(base, section, { kind: 'inRow', rowId: 'r1', index: 0 }))).toEqual(['a:12', 'section[]', 'b:6,c:6', 'section[d:12]']);
  });
});
