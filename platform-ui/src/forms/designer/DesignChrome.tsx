// The chrome the designer draws over the live form: selection outlines, drag handles, drop zones,
// resize handles. Implemented as the hooks the layout template calls for every row, block and cell.
import { useRef, useState, type CSSProperties, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import AddIcon from '@mui/icons-material/Add';
import type { DesignerHooks } from '@orchestration/forms';
import type { LayoutCell, SectionBlock, TabBlock, TabsBlock } from '@orchestration/forms';
import { GRID, MAX_CELLS, isFieldCell } from '@orchestration/forms';
import { cellAt, containerIdAt, nodeAtPath, type DropTarget } from '../blocks';
import { typeLabel, type FormSpec, type RowSpec } from '../fieldModel';
import { evaluateRules } from '@orchestration/forms';

export const PALETTE_MIME = 'text/palette-type';
export const NODE_MIME = 'text/node-id';

export interface DesignState {
  spec: FormSpec;
  selectedId: string | null;
  select: (id: string | null) => void;
  /** True while a control or node is being dragged, so drop zones open up */
  dragging: boolean;
  setDragging: (on: boolean) => void;
  drop: (target: DropTarget, e: DragEvent) => void;
  remove: (id: string) => void;
  /** Width change while dragging the handle (transient) and when the mouse is released (committed) */
  resize: (id: string, span: number, commit: boolean) => void;
  addTab: (tabsId: string) => void;
  /** Shows a tab of a tabs block (by the block's layout path) */
  openTab: (tabsPath: number[], index: number) => void;
  /** Values the rules see in the canvas */
  scope: Record<string, unknown>;
}

const PRIMARY = '#005daa';

const hiddenStyle: CSSProperties = { opacity: 0.45 };

function useDropZone(onDrop: (e: DragEvent) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(NODE_MIME) ? 'move' : 'copy';
        if (!over) setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        onDrop(e);
      }
    }
  };
}

function Gap({ state, target }: { state: DesignState; target: DropTarget }) {
  const zone = useDropZone((e) => state.drop(target, e));
  const open = state.dragging;
  return (
    <Box {...zone.props} data-testid="drop-gap" sx={{ height: 16, mx: -0.5, display: 'flex', alignItems: 'center' }}>
      <Box sx={{ height: zone.over ? 4 : open ? 2 : 0, width: '100%', borderRadius: 2, bgcolor: zone.over ? PRIMARY : 'rgba(0,93,170,0.25)', transition: 'height 0.1s' }} />
    </Box>
  );
}

function ResizeHandle({ state, id, span, rowEl }: { state: DesignState; id: string; span: number; rowEl: () => HTMLElement | null }) {
  const start = useRef<{ x: number; span: number; unit: number } | null>(null);
  const onMouseDown = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const row = rowEl();
    const unit = (row?.getBoundingClientRect().width ?? 600) / GRID;
    start.current = { x: e.clientX, span, unit };
    let last = span;
    const move = (ev: MouseEvent) => {
      if (!start.current) return;
      const next = Math.max(1, Math.min(GRID, start.current.span + Math.round((ev.clientX - start.current.x) / start.current.unit)));
      if (next !== last) {
        last = next;
        state.resize(id, next, false);
      }
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      start.current = null;
      state.resize(id, last, true);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  return (
    <Tooltip title={`Width: ${span} of ${GRID}. Drag to change.`} placement="top" disableInteractive>
      <Box
        onMouseDown={onMouseDown}
        onClick={(e) => e.stopPropagation()}
        data-testid="resize-handle"
        aria-label={`resize ${id}`}
        sx={{ position: 'absolute', top: 0, bottom: 0, right: -4, width: 8, cursor: 'col-resize', zIndex: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', '&:hover > div': { bgcolor: PRIMARY } }}
      >
        <Box sx={{ width: 3, height: 28, borderRadius: 2, bgcolor: 'rgba(0,93,170,0.5)' }} />
      </Box>
    </Tooltip>
  );
}

function DesignCell({ state, cell, rowPath, index, content, span }: { state: DesignState; cell: LayoutCell; rowPath: number[]; index: number; content: ReactNode; span: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overSide, setOverSide] = useState<'left' | 'right' | null>(null);
  const spec = cellAt(state.spec.blocks, rowPath, index);
  const row = nodeAtPath(state.spec.blocks, rowPath) as RowSpec | null;
  if (!spec || !row) return <div className="form-cell" data-span={span} style={{ '--span': span } as CSSProperties}>{content}</div>;
  const selected = state.selectedId === spec.id;
  const hidden = !evaluateRules(spec.rules, state.scope).visible;
  const name = isFieldCell(cell) ? cell.field : typeLabel(spec.type);
  const room = row.cells.length < MAX_CELLS;
  /** Dropping on the left half puts the newcomer before this cell, on the right half after it */
  const sideOf = (e: DragEvent): 'left' | 'right' => {
    const box = ref.current?.getBoundingClientRect();
    return box && e.clientX < box.left + box.width / 2 ? 'left' : 'right';
  };
  const targetFor = (side: 'left' | 'right'): DropTarget => (room ? { kind: 'inRow', rowId: row.id, index: side === 'left' ? index : index + 1 } : { kind: 'between', containerId: containerIdAt(state.spec.blocks, rowPath.slice(0, -1)) ?? null, index: rowPath[rowPath.length - 1] + 1 });
  return (
    <div
      ref={ref}
      className="form-cell design-cell"
      data-span={span}
      data-testid={`cell-${spec.name}`}
      data-field={isFieldCell(cell) ? cell.field : undefined}
      data-selected={selected || undefined}
      style={{ '--span': span, position: 'relative' } as CSSProperties}
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.setData(NODE_MIME, spec.id);
        e.dataTransfer.effectAllowed = 'move';
        state.setDragging(true);
        state.select(spec.id);
      }}
      onDragEnd={() => state.setDragging(false)}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(NODE_MIME) ? 'move' : 'copy';
        const side = sideOf(e);
        if (side !== overSide) setOverSide(side);
      }}
      onDragLeave={() => setOverSide(null)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOverSide(null);
        state.drop(targetFor(sideOf(e)), e);
      }}
      onClick={(e) => {
        e.stopPropagation();
        state.select(spec.id);
      }}
    >
      <Box
        sx={{
          position: 'relative',
          borderRadius: 1,
          outline: selected ? `2px solid ${PRIMARY}` : '1px dashed transparent',
          outlineOffset: 3,
          '&:hover': { outline: selected ? `2px solid ${PRIMARY}` : '1px dashed rgba(0,93,170,0.5)' },
          cursor: 'grab',
          minHeight: 24,
          ...(hidden ? hiddenStyle : {})
        }}
      >
        {/* The control itself is for looking at: clicks select, typing happens in Test mode */}
        <Box sx={{ pointerEvents: 'none' }}>{content}</Box>
        {selected && (
          <Box sx={{ position: 'absolute', top: -26, left: -3, display: 'flex', alignItems: 'center', gap: 0.25, bgcolor: PRIMARY, color: '#fff', borderRadius: '4px 4px 0 0', pl: 0.5, pr: 0.25, height: 22, zIndex: 5, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
            <DragIndicatorIcon sx={{ fontSize: 16, opacity: 0.8 }} />
            <Typography variant="caption" sx={{ fontWeight: 600, fontFamily: isFieldCell(cell) ? 'monospace' : undefined }}>
              {name}
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.8 }}>
              · {typeLabel(spec.type)} · {span}/{GRID}
            </Typography>
            {hidden && (
              <Tooltip title="Hidden by its rule for the sample values">
                <VisibilityOffIcon sx={{ fontSize: 14, ml: 0.5 }} />
              </Tooltip>
            )}
            <IconButton size="small" aria-label={`remove ${spec.name}`} onClick={() => state.remove(spec.id)} sx={{ color: '#fff', p: 0.25, ml: 0.25 }}>
              <DeleteOutlineIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Box>
        )}
      </Box>
      {/* Where a dragged control would land */}
      {overSide && state.dragging && (
        <Box data-testid={`drop-${overSide}`} sx={{ position: 'absolute', top: 0, bottom: 0, width: 4, borderRadius: 2, bgcolor: PRIMARY, zIndex: 4, ...(room ? (overSide === 'left' ? { left: -10 } : { right: -10 }) : { left: 0, right: 0, top: 'auto', bottom: -8, height: 4, width: 'auto' }) }} />
      )}
      <ResizeHandle state={state} id={spec.id} span={span} rowEl={() => ref.current?.parentElement ?? null} />
    </div>
  );
}

function BlockFrame({ state, id, label, content, hidden }: { state: DesignState; id: string; label: string; content: ReactNode; hidden?: boolean }) {
  const selected = state.selectedId === id;
  return (
    <Box
      data-testid={`block-${id}`}
      data-selected={selected || undefined}
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.setData(NODE_MIME, id);
        e.dataTransfer.effectAllowed = 'move';
        state.setDragging(true);
        state.select(id);
      }}
      onDragEnd={() => state.setDragging(false)}
      onClick={(e) => {
        e.stopPropagation();
        state.select(id);
      }}
      sx={{
        position: 'relative',
        borderRadius: 1,
        p: 1,
        pt: 1.5,
        border: selected ? `2px solid ${PRIMARY}` : '1px dashed rgba(0,93,170,0.35)',
        '&:hover': { borderColor: PRIMARY },
        ...(hidden ? hiddenStyle : {})
      }}
    >
      <Box sx={{ position: 'absolute', top: -11, left: 8, display: 'flex', alignItems: 'center', gap: 0.25, bgcolor: selected ? PRIMARY : 'background.paper', color: selected ? '#fff' : 'text.secondary', border: selected ? 0 : '1px dashed rgba(0,93,170,0.35)', borderRadius: 1, px: 0.5, height: 20, zIndex: 5, cursor: 'grab' }} onClick={(e) => e.stopPropagation()}>
        <DragIndicatorIcon sx={{ fontSize: 14, opacity: 0.8 }} />
        <Typography variant="caption" sx={{ fontWeight: 600 }} onClick={() => state.select(id)}>
          {label}
        </Typography>
        {hidden && <VisibilityOffIcon sx={{ fontSize: 13, ml: 0.5 }} />}
        {selected && (
          <IconButton size="small" aria-label={`remove ${label}`} onClick={() => state.remove(id)} sx={{ color: '#fff', p: 0.125, ml: 0.25 }}>
            <DeleteOutlineIcon sx={{ fontSize: 14 }} />
          </IconButton>
        )}
      </Box>
      {content}
    </Box>
  );
}

export function makeDesignerHooks(state: DesignState, revision: number): DesignerHooks {
  return {
    hiddenStyle,
    revision,
    cell: (cell, rowPath, index, content, span) => <DesignCell state={state} cell={cell} rowPath={rowPath} index={index} content={content} span={span} />,
    gap: (containerPath, index) => {
      const containerId = containerIdAt(state.spec.blocks, containerPath);
      if (containerId === undefined) return null;
      return <Gap state={state} target={{ kind: 'between', containerId, index }} />;
    },
    row: (path, content) => {
      const row = nodeAtPath(state.spec.blocks, path) as RowSpec | null;
      if (!row) return content;
      const selected = state.selectedId === row.id;
      return (
        <Box
          data-testid={`row-${row.id}`}
          onClick={(e) => {
            e.stopPropagation();
            state.select(row.id);
          }}
          sx={{ position: 'relative', py: 0.5, px: 0.5, mx: -0.5, borderRadius: 1, outline: selected ? `1px solid ${PRIMARY}` : 'none', '&:hover': { bgcolor: 'rgba(0,93,170,0.03)' } }}
        >
          {content}
        </Box>
      );
    },
    block: (block: SectionBlock | TabsBlock, path, content) => {
      const node = nodeAtPath(state.spec.blocks, path);
      if (!node || !('kind' in node)) return content;
      const hidden = 'section' in block && !evaluateRules(block.rules, state.scope).visible;
      return <BlockFrame state={state} id={node.id} label={'section' in block ? `Section: ${block.section}` : 'Tabs'} content={content} hidden={hidden} />;
    },
    tabLabel: (tab: TabBlock, tabsPath, tabIndex) => {
      const node = nodeAtPath(state.spec.blocks, [...tabsPath, tabIndex]);
      const id = node && !('kind' in node) ? node.id : null;
      const selected = id !== null && state.selectedId === id;
      return (
        <Box
          component="span"
          data-testid={`tab-label-${tab.label}`}
          onClick={(e) => {
            // Selecting the tab also shows it; the frame around the tabs block must not take the selection
            e.stopPropagation();
            state.openTab(tabsPath, tabIndex);
            if (id) state.select(id);
          }}
          sx={{ px: 0.5, borderRadius: 0.5, outline: selected ? `2px solid ${PRIMARY}` : 'none', outlineOffset: 2 }}
        >
          {tab.label}
        </Box>
      );
    },
    addTab: (tabsPath) => {
      const node = nodeAtPath(state.spec.blocks, tabsPath);
      const id = node && 'kind' in node && node.kind === 'tabs' ? node.id : null;
      return (
        <Tooltip title="Add a tab">
          <IconButton
            size="small"
            aria-label="add tab"
            component="span"
            onClick={(e) => {
              e.stopPropagation();
              if (id) state.addTab(id);
            }}
            sx={{ pointerEvents: 'auto' }}
          >
            <AddIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      );
    }
  };
}
