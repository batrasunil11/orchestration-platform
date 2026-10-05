// The form designer: palette on the left, the live form as the canvas in the middle, properties on the
// right. Drag controls onto the canvas, drag cells between rows, resize them, select anything to edit
// it; undo and redo; Test mode fills the form in exactly as the inbox would.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Alert, Box, IconButton, Paper, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { FormDefinition } from '../../usecases/catalog';
import { FormView } from '@orchestration/forms';
import { cloneNode, findNode, insertBlock, insertCell, moveNode, positionOf, removeNode, resizeCell, updateBlock, type DropTarget } from '../blocks';
import { DEFAULT_COLUMNS, allFields, defaultSpan, fieldNameFrom, isDataType, nextId, typeLabel, type BlockSpec, type FieldSpec, type FormSpec, type PaletteType, type TabsSpec } from '../fieldModel';
import { makeDesignerHooks, NODE_MIME, PALETTE_MIME, type DesignState } from './DesignChrome';
import { Palette } from './Palette';
import { PropertiesPane } from './PropertiesPane';
import type { VariableOption } from './RuleEditor';

export const CANVAS_WIDTHS = { desktop: 1400, laptop: 1180, tablet: 820, phone: 400 } as const;
export type CanvasWidth = keyof typeof CANVAS_WIDTHS;
const WIDTH_LABELS: Record<CanvasWidth, string> = { desktop: 'Desktop (xl)', laptop: 'Laptop (lg)', tablet: 'Tablet', phone: 'Phone' };

interface DesignerProps {
  spec: FormSpec;
  definition: FormDefinition;
  onChange: (spec: FormSpec) => void;
  /** Sample case variables the canvas and Test mode use */
  sampleContext: Record<string, unknown>;
  /** Richer scope for the properties pane (sample values for the form's own fields too); defaults to sampleContext */
  helperScope?: Record<string, unknown>;
  variables: VariableOption[];
  formSettings: ReactNode;
  /** Below the form settings when nothing is selected */
  sidePanel?: ReactNode;
  /** A panel under the canvas (the variables), toggled from the toolbar */
  bottomPanel?: ReactNode;
  bottomPanelLabel?: string;
  bottomPanelOpen?: boolean;
  onToggleBottomPanel?: () => void;
}

/** A new control of a type with sensible defaults; the name follows the label until edited */
export function newCell(type: PaletteType, spec: FormSpec): FieldSpec | BlockSpec {
  if (type === 'section') return { kind: 'section', id: nextId('s'), title: 'New section', blocks: [] };
  if (type === 'tabs') return { kind: 'tabs', id: nextId('t'), tabs: [{ id: nextId('tab'), label: 'Tab 1', blocks: [] }, { id: nextId('tab'), label: 'Tab 2', blocks: [] }] };
  const n = allFields(spec.blocks).length + 1;
  const data = isDataType(type);
  const label = data ? `${typeLabel(type)} ${n}` : type === 'callout' ? 'Note' : type === 'link' ? 'Open in CRM' : type === 'actionButton' ? 'Refresh' : '';
  const cell: FieldSpec = { id: nextId('f'), name: data ? fieldNameFrom(label) : nextId('d'), label, type, required: false, span: defaultSpan(type) };
  if (type === 'select' || type === 'multiselect' || type === 'autocomplete') cell.options = [{ value: 'OPTION_A', label: 'Option A' }, { value: 'OPTION_B', label: 'Option B' }];
  if (type === 'autocomplete') cell.source = 'options';
  if (type === 'decision') {
    cell.label = 'Decision';
    cell.name = 'decision';
    cell.required = true;
    cell.options = [
      { value: 'APPROVE', label: 'Approve', colour: 'success' },
      { value: 'REQUEST_INFO', label: 'Request more information' },
      { value: 'REJECT', label: 'Reject', colour: 'error' }
    ];
  }
  if (type === 'tree') {
    cell.source = 'options';
    cell.options = [
      { value: 'DESK', label: 'Desk' },
      { value: 'BOOK_A', label: 'Book A', parent: 'DESK' },
      { value: 'BOOK_B', label: 'Book B', parent: 'DESK' }
    ];
  }
  if (type === 'table' || type === 'dataGrid') cell.columns = DEFAULT_COLUMNS;
  if (type === 'group') {
    cell.columns = [
      { name: 'name', label: 'Name', type: 'text' },
      { name: 'share', label: 'Share (%)', type: 'number' }
    ];
    cell.itemLabel = 'Item';
  }
  if (type === 'amount') cell.currency = 'USD';
  if (type === 'calculated') {
    cell.resultType = 'number';
    cell.format = 'amount';
  }
  if (type === 'textBlock') cell.text = 'Explain what this part of the form is for. **Bold**, *italic* and {{variable}} work here.';
  if (type === 'callout') cell.text = 'Something the person filling this in should know.';
  if (type === 'callout') cell.severity = 'info';
  if (type === 'link') {
    cell.href = 'https://example.com/{{caseReference}}';
    cell.icon = 'openInNew';
    cell.span = 4;
  }
  if (type === 'actionButton') {
    cell.action = 'openLink';
    cell.href = 'https://example.com/';
    cell.span = 4;
  }
  if (type === 'caseDetails') cell.variables = [...spec.context];
  if (type === 'display') cell.variable = spec.context[0] ?? '';
  return cell;
}

/** Makes a copied field's name unique */
const uniqueName = (taken: Set<string>) => (name: string) => {
  let candidate = `${name}Copy`;
  let i = 2;
  while (taken.has(candidate)) candidate = `${name}Copy${i++}`;
  taken.add(candidate);
  return candidate;
};

export function Designer({ spec, definition, onChange, sampleContext, helperScope, variables, formSettings, sidePanel, bottomPanel, bottomPanelLabel, bottomPanelOpen, onToggleBottomPanel }: DesignerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<'design' | 'test'>('design');
  const [width, setWidth] = useState<CanvasWidth>('laptop');
  const [openTabs, setOpenTabs] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [showPalette, setShowPalette] = useState(true);
  const [showProps, setShowProps] = useState(true);
  const [available, setAvailable] = useState(1200);
  const canvasRef = useRef<HTMLDivElement>(null);
  const past = useRef<FormSpec[]>([]);
  const future = useRef<FormSpec[]>([]);
  const transientBase = useRef<FormSpec | null>(null);
  const [, bump] = useState(0);
  // Changes made elsewhere (the variables panel, the form settings) join the history too
  const lastSpec = useRef(spec);
  const ownChange = useRef(false);
  useEffect(() => {
    if (spec === lastSpec.current) return;
    if (!ownChange.current && !transientBase.current) {
      past.current.push(lastSpec.current);
      future.current = [];
      if (past.current.length > 100) past.current.shift();
      bump((n) => n + 1);
    }
    ownChange.current = false;
    lastSpec.current = spec;
  }, [spec]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const change = useCallback(
    (next: FormSpec, transient = false) => {
      if (transient) {
        if (!transientBase.current) transientBase.current = spec;
      } else {
        past.current.push(transientBase.current ?? spec);
        transientBase.current = null;
        future.current = [];
        if (past.current.length > 100) past.current.shift();
      }
      ownChange.current = true;
      onChange(next);
      bump((n) => n + 1);
    },
    [onChange, spec]
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(spec);
    ownChange.current = true;
    onChange(prev);
    bump((n) => n + 1);
  }, [onChange, spec]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(spec);
    ownChange.current = true;
    onChange(next);
    bump((n) => n + 1);
  }, [onChange, spec]);

  const remove = useCallback(
    (id: string) => {
      change({ ...spec, blocks: removeNode(spec.blocks, id) });
      setSelectedId((s) => (s === id ? null : s));
    },
    [change, spec]
  );

  /** Where a click on the palette puts a new control: inside the selected container, after the selected cell's row, else at the end */
  const defaultTarget = (): DropTarget => {
    const found = selectedId ? findNode(spec.blocks, selectedId) : null;
    if (found) {
      const node = found.node;
      if (!('kind' in node) && 'blocks' in node) return { kind: 'between', containerId: node.id, index: node.blocks.length };
      if ('kind' in node && node.kind === 'section') return { kind: 'between', containerId: node.id, index: node.blocks.length };
      if ('kind' in node && node.kind === 'tabs') {
        const tab = node.tabs[openTabs[pathOfBlock(spec.blocks, node.id)] ?? 0] ?? node.tabs[0];
        return { kind: 'between', containerId: tab.id, index: tab.blocks.length };
      }
      const pos = positionOf(spec.blocks, selectedId!);
      if (pos) return { kind: 'between', containerId: pos.containerId, index: pos.index + 1 };
    }
    return { kind: 'between', containerId: null, index: spec.blocks.length };
  };

  const place = (type: PaletteType, target: DropTarget) => {
    const node = newCell(type, spec);
    const blocks = 'kind' in node ? insertBlock(spec.blocks, node, target) : insertCell(spec.blocks, node, target);
    change({ ...spec, blocks });
    setSelectedId(node.id);
  };

  const drop = (target: DropTarget, e: DragEvent) => {
    setDragging(false);
    const type = e.dataTransfer.getData(PALETTE_MIME) as PaletteType;
    const nodeId = e.dataTransfer.getData(NODE_MIME);
    if (type) place(type, target);
    else if (nodeId) {
      const blocks = moveNode(spec.blocks, nodeId, target);
      if (blocks !== spec.blocks) change({ ...spec, blocks });
      setSelectedId(nodeId);
    }
  };

  const duplicate = useCallback(() => {
    if (!selectedId) return;
    const found = findNode(spec.blocks, selectedId);
    const pos = positionOf(spec.blocks, selectedId);
    if (!found || !pos || (!('kind' in found.node) && 'blocks' in found.node)) return;
    const taken = new Set(allFields(spec.blocks).map((f) => f.name));
    const copy = cloneNode(found.node as BlockSpec | FieldSpec, uniqueName(taken));
    const target: DropTarget = { kind: 'between', containerId: pos.containerId, index: pos.index + 1 };
    change({ ...spec, blocks: 'kind' in copy ? insertBlock(spec.blocks, copy, target) : insertCell(spec.blocks, copy, target) });
    setSelectedId(copy.id);
  }, [change, selectedId, spec]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) (e.preventDefault(), undo());
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) (e.preventDefault(), redo());
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedId) (e.preventDefault(), duplicate());
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && mode === 'design') (e.preventDefault(), remove(selectedId));
      else if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, duplicate, remove, selectedId, mode]);

  const scope = sampleContext;
  const state: DesignState = {
    spec,
    selectedId,
    select: (id) => {
      setSelectedId(id);
      if (id) {
        // Selecting something inside a closed tab opens that tab
        const found = findNode(spec.blocks, id);
        if (found?.containerId) {
          const container = findNode(spec.blocks, found.containerId);
          if (container && !('kind' in container.node) && 'blocks' in container.node) {
            const tabs = findNode(spec.blocks, container.containerId!)?.node as TabsSpec | undefined;
            const index = tabs?.tabs.findIndex((t) => t.id === found.containerId) ?? -1;
            if (tabs && index >= 0) setOpenTabs((o) => ({ ...o, [pathOfBlock(spec.blocks, tabs.id)]: index }));
          }
        }
      }
    },
    dragging,
    setDragging,
    drop,
    remove,
    resize: (id, span, commit) => {
      const base = transientBase.current ?? spec;
      const blocks = resizeCell(base.blocks, id, span);
      change({ ...spec, blocks }, !commit);
    },
    openTab: (tabsPath, index) => setOpenTabs((o) => ({ ...o, [tabsPath.join('.')]: index })),
    addTab: (tabsId) => {
      const tab = { id: nextId('tab'), label: `Tab ${(findNode(spec.blocks, tabsId)?.node as TabsSpec).tabs.length + 1}`, blocks: [] };
      change({ ...spec, blocks: updateBlock(spec.blocks, tabsId, (n) => ({ ...(n as TabsSpec), tabs: [...(n as TabsSpec).tabs, tab] })) });
      setSelectedId(tab.id);
    },
    scope
  };
  const revision = useRef(0);
  const hooks = useMemo(() => makeDesignerHooks(state, ++revision.current), [spec, selectedId, dragging, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const canvasWidth = CANVAS_WIDTHS[width];
  const zoom = Math.min(1, (available - 32) / canvasWidth);

  return (
    <Box data-designer sx={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <Paper square variant="outlined" sx={{ width: showPalette ? 230 : 36, flexShrink: 0, borderWidth: '0 1px 0 0', overflow: 'auto', p: showPalette ? 1.5 : 0.5, transition: 'width 0.15s' }}>
        <Stack direction="row" sx={{ alignItems: 'center', mb: showPalette ? 1 : 0 }}>
          {showPalette && (
            <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
              Controls
            </Typography>
          )}
          <IconButton size="small" onClick={() => setShowPalette((s) => !s)} aria-label={showPalette ? 'hide controls' : 'show controls'}>
            {showPalette ? <ChevronLeftIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
        </Stack>
        {showPalette && <Palette onAdd={(type) => place(type, defaultTarget())} onDragStart={() => setDragging(true)} onDragEnd={() => setDragging(false)} />}
      </Paper>

      <Box ref={canvasRef} sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper', flexWrap: 'wrap' }} useFlexGap>
          <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && (setMode(v), setPreview(null))} aria-label="canvas mode">
            <ToggleButton value="design">Design</ToggleButton>
            <ToggleButton value="test">Test</ToggleButton>
          </ToggleButtonGroup>
          <Tooltip title="Undo (Ctrl+Z)">
            <span>
              <IconButton size="small" onClick={undo} disabled={!past.current.length} aria-label="undo">
                <UndoIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Redo (Ctrl+Y)">
            <span>
              <IconButton size="small" onClick={redo} disabled={!future.current.length} aria-label="redo">
                <RedoIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          {bottomPanel && (
            <ToggleButton size="small" value="panel" selected={Boolean(bottomPanelOpen)} onChange={onToggleBottomPanel} sx={{ textTransform: 'none', px: 1.5 }} aria-label={`toggle ${bottomPanelLabel ?? 'panel'}`}>
              {bottomPanelLabel ?? 'Panel'}
            </ToggleButton>
          )}
          <Box sx={{ flexGrow: 1 }} />
          <ToggleButtonGroup size="small" exclusive value={width} onChange={(_, v) => v && setWidth(v)} aria-label="preview width">
            {(Object.keys(CANVAS_WIDTHS) as CanvasWidth[]).map((w) => (
              <ToggleButton key={w} value={w} sx={{ textTransform: 'none' }}>
                {WIDTH_LABELS[w]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {zoom < 1 && (
            <Typography variant="caption" color="text.secondary">
              shown at {Math.round(zoom * 100)} %
            </Typography>
          )}
        </Stack>
        <Box sx={{ flex: 1, overflow: 'auto', p: 2 }} onClick={() => setSelectedId(null)} data-testid="form-preview">
          <Box sx={{ width: canvasWidth, zoom, mx: 'auto' }}>
            <Paper variant="outlined" sx={{ p: 3, pt: 2.5 }} data-testid="canvas">
              <Typography variant="h6" gutterBottom>
                {definition.title}
              </Typography>
              {mode === 'design' ? (
                <FormView form={definition} caseData={scope} submitLabel="Submit" onSubmit={() => {}} designer={hooks} openTabs={openTabs} onOpenTab={(key, index) => setOpenTabs((o) => ({ ...o, [key]: index }))} />
              ) : (
                <FormView key={JSON.stringify(definition)} form={definition} caseData={scope} submitLabel="Submit (test)" onSubmit={setPreview} openTabs={openTabs} onOpenTab={(key, index) => setOpenTabs((o) => ({ ...o, [key]: index }))} />
              )}
            </Paper>
            {mode === 'test' && preview && (
              <Alert severity="info" sx={{ mt: 2 }} onClose={() => setPreview(null)}>
                <Typography variant="caption" sx={{ display: 'block', mb: 0.5 }}>
                  These values would become case data:
                </Typography>
                <Box component="pre" sx={{ m: 0, fontSize: 12, whiteSpace: 'pre-wrap' }} data-testid="preview-values">
                  {JSON.stringify(preview, null, 2)}
                </Box>
              </Alert>
            )}
            {mode === 'design' && spec.blocks.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
                No fields yet. Click or drag a control from the left.
              </Typography>
            )}
          </Box>
        </Box>
        {bottomPanel && bottomPanelOpen && (
          <Paper square variant="outlined" sx={{ height: 300, flexShrink: 0, borderWidth: '1px 0 0 0', p: 1.5, overflow: 'hidden' }} data-testid="bottom-panel">
            {bottomPanel}
          </Paper>
        )}
      </Box>

      <Paper square variant="outlined" sx={{ width: showProps ? 360 : 36, flexShrink: 0, borderWidth: '0 0 0 1px', overflow: 'auto', p: showProps ? 2 : 0.5, transition: 'width 0.15s' }}>
        <Stack direction="row" sx={{ alignItems: 'center', mb: showProps ? 1.5 : 0 }}>
          <IconButton size="small" onClick={() => setShowProps((s) => !s)} aria-label={showProps ? 'hide properties' : 'show properties'}>
            {showProps ? <ChevronRightIcon fontSize="small" /> : <ChevronLeftIcon fontSize="small" />}
          </IconButton>
          {showProps && (
            <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
              {selectedId ? 'Selected' : 'Form'}
            </Typography>
          )}
        </Stack>
        {showProps && (
          <PropertiesPane
            spec={spec}
            selectedId={selectedId}
            onChange={(next) => change(next)}
            onSelect={setSelectedId}
            variables={variables}
            scope={helperScope ?? scope}
            formSettings={
              <Stack spacing={2}>
                {formSettings}
                {sidePanel}
              </Stack>
            }
          />
        )}
      </Paper>
    </Box>
  );
}

/** The path key of a block (see formContext.ts) for the open-tab map */
function pathOfBlock(blocks: BlockSpec[], id: string): string {
  const walk = (list: BlockSpec[], trail: number[]): number[] | null => {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.id === id) return [...trail, i];
      if (b.kind === 'section') {
        const r = walk(b.blocks, [...trail, i]);
        if (r) return r;
      } else if (b.kind === 'tabs') {
        for (let k = 0; k < b.tabs.length; k++) {
          const r = walk(b.tabs[k].blocks, [...trail, i, k]);
          if (r) return r;
        }
      }
    }
    return null;
  };
  return (walk(blocks, []) ?? []).join('.');
}
