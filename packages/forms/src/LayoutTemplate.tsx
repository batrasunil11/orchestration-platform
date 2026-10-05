// Arranges a form's fields as its "ui:layout" asks: rows on a 12-column grid, sections (optionally
// collapsible), tabs (with error badges) and display blocks. Used as the object template of the
// renderer; forms without a layout render one field per row. In the builder, the designer hooks in
// the form context wrap every row, block and cell with selection and drag-and-drop chrome.
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { Badge, Box, Collapse, IconButton, Tab, Tabs, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { ObjectFieldTemplateProps } from '@rjsf/utils';
import { pathKey, type PlatformFormContext } from './formContext';
import { Callout, CaseDetails, DisplayValue, FormDivider, TextBlock } from './display';
import { ActionButton, LinkBlock } from './actions';
import { GRID, isFieldCell, isRow, isSectionBlock, layoutOf, placedFields, spanOf, type LayoutBlock, type LayoutCell, type RowBlock, type SectionBlock, type TabsBlock } from './layout';
import { evaluateRules } from './rules';
import './forms.css';

type Property = ObjectFieldTemplateProps['properties'][number];

interface Env {
  ctx: PlatformFormContext;
  byName: Map<string, Property>;
}

const EMPTY_CONTEXT: PlatformFormContext = { scope: {}, caseData: {}, openTabs: {}, setOpenTab: () => {} };

/** Field names a block contains, for the error badges */
function fieldsIn(blocks: LayoutBlock[]): string[] {
  return placedFields(blocks);
}

function CellContent({ cell, env }: { cell: LayoutCell; env: Env }) {
  const { scope } = env.ctx;
  if (isFieldCell(cell)) return <>{env.byName.get(cell.field)?.content}</>;
  if ('text' in cell) return <TextBlock text={cell.text} scope={scope} />;
  if ('callout' in cell) return <Callout text={cell.callout} title={cell.title} severity={cell.severity} scope={scope} />;
  if ('divider' in cell) return <FormDivider />;
  if ('spacer' in cell) return <Box sx={{ minHeight: 8 }} />;
  if ('caseDetails' in cell) return <CaseDetails variables={cell.caseDetails} title={cell.title} scope={{ ...env.ctx.caseData, ...scope }} />;
  if ('display' in cell) return <DisplayValue variable={cell.display} label={cell.label} format={cell.format} scope={scope} />;
  if ('link' in cell) return <LinkBlock cell={cell} scope={scope} designer={Boolean(env.ctx.designer)} />;
  if ('action' in cell) return <ActionButton cell={cell} scope={scope} patch={env.ctx.patch} emit={env.ctx.emit} designer={Boolean(env.ctx.designer)} />;
  return null;
}

function Row({ block, path, env }: { block: RowBlock; path: number[]; env: Env }) {
  const { designer, scope } = env.ctx;
  const cells = block.row.map((cell, i) => {
    const span = spanOf(cell, block.row.length);
    const outcome = evaluateRules('rules' in cell ? cell.rules : undefined, scope);
    if (isFieldCell(cell)) {
      const property = env.byName.get(cell.field);
      if (!property || property.hidden) {
        // A field a rule hides (or one the schema no longer has): the designer still shows its place
        if (!designer) return null;
        const content = <Box sx={{ p: 1, border: '1px dashed', borderColor: 'divider', borderRadius: 1, color: 'text.secondary', fontSize: 13 }}>{cell.field}</Box>;
        return <Fragment key={i}>{designer.cell(cell, path, i, content, span)}</Fragment>;
      }
    } else if (!outcome.visible && !designer) {
      return null;
    }
    const content = <CellContent cell={cell} env={env} />;
    if (designer) return <Fragment key={i}>{designer.cell(cell, path, i, content, span)}</Fragment>;
    return (
      <div key={i} className="form-cell" data-span={span} style={{ '--span': span } as CSSProperties}>
        {content}
      </div>
    );
  });
  const content = <div className="form-row">{cells}</div>;
  return designer ? <>{designer.row(path, content)}</> : content;
}

function Section({ block, path, env }: { block: SectionBlock; path: number[]; env: Env }) {
  const { designer, scope } = env.ctx;
  const [open, setOpen] = useState(!block.collapsed || Boolean(designer));
  const outcome = evaluateRules(block.rules, scope);
  if (!outcome.visible && !designer) return null;
  const expanded = block.collapsible ? open : true;
  const body = (
    <Box className="form-section" style={!outcome.visible ? designer?.hiddenStyle : undefined} data-testid={`section-${block.section}`}>
      <Box className="form-section-header" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="subtitle1">{block.section}</Typography>
          {block.description && (
            <Typography variant="body2" color="text.secondary">
              {block.description}
            </Typography>
          )}
        </Box>
        {block.collapsible && (
          <IconButton size="small" aria-label={expanded ? `collapse ${block.section}` : `expand ${block.section}`} onClick={() => setOpen((o) => !o)} sx={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
            <ExpandMoreIcon fontSize="small" />
          </IconButton>
        )}
      </Box>
      <Collapse in={expanded} unmountOnExit={false}>
        <Box className="form-section-body">
          <Blocks blocks={block.blocks} path={path} env={env} />
        </Box>
      </Collapse>
    </Box>
  );
  return designer ? <>{designer.block(block, path, body)}</> : body;
}

function TabsView({ block, path, env }: { block: TabsBlock; path: number[]; env: Env }) {
  const { designer, scope, errors, openTabs, setOpenTab } = env.ctx;
  const key = pathKey(path);
  const visible = block.tabs.map((t) => evaluateRules(t.rules, scope).visible || Boolean(designer));
  const wanted = openTabs[key] ?? 0;
  const current = visible[wanted] ? wanted : Math.max(0, visible.findIndex(Boolean));
  const body = (
    <Box className="form-tabs" data-testid="form-tabs">
      <Tabs value={current} onChange={(_, v) => setOpenTab(key, v)} variant="scrollable" scrollButtons="auto" sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 40 }}>
        {block.tabs.map((tab, i) => {
          const count = errors ? fieldsIn(tab.blocks).filter((f) => errors.has(f)).length : 0;
          const label = designer ? designer.tabLabel(tab, path, i) : tab.label;
          return (
            <Tab
              key={i}
              value={i}
              sx={{ minHeight: 40, textTransform: 'none', display: visible[i] ? undefined : 'none', ...(designer && !evaluateRules(tab.rules, scope).visible ? { opacity: 0.5 } : {}) }}
              label={
                count > 0 ? (
                  <Badge badgeContent={count} color="error" sx={{ '& .MuiBadge-badge': { right: -12, top: 2 } }}>
                    {label}
                  </Badge>
                ) : (
                  label
                )
              }
            />
          );
        })}
        {designer && <Tab value={-1} disabled sx={{ minHeight: 40, minWidth: 0, p: 0, opacity: '1 !important' }} label={designer.addTab(path)} />}
      </Tabs>
      {block.tabs.map((tab, i) => (
        <Box key={i} role="tabpanel" hidden={i !== current} className="form-tab-panel" sx={{ pt: 2 }} data-testid={`tab-${tab.label}`}>
          {i === current && <Blocks blocks={tab.blocks} path={[...path, i]} env={env} />}
        </Box>
      ))}
    </Box>
  );
  return designer ? <>{designer.block(block, path, body)}</> : body;
}

function Blocks({ blocks, path, env }: { blocks: LayoutBlock[]; path: number[]; env: Env }) {
  const { designer } = env.ctx;
  return (
    <div className="form-blocks">
      {blocks.map((block, i) => (
        <Fragment key={i}>
          {designer?.gap(path, i)}
          {isRow(block) ? <Row block={block} path={[...path, i]} env={env} /> : isSectionBlock(block) ? <Section block={block} path={[...path, i]} env={env} /> : <TabsView block={block} path={[...path, i]} env={env} />}
        </Fragment>
      ))}
      {designer?.gap(path, blocks.length)}
    </div>
  );
}

export function LayoutObjectFieldTemplate({ properties, uiSchema, title, description, fieldPathId, registry }: ObjectFieldTemplateProps) {
  const ctx = ((registry.formContext as PlatformFormContext | undefined) ?? EMPTY_CONTEXT) as PlatformFormContext;
  const isRoot = fieldPathId.$id === 'root';
  const layout = isRoot ? layoutOf(uiSchema as Record<string, unknown> | undefined) : null;
  const byName = new Map(properties.map((p) => [p.name, p]));
  const placed = new Set(layout ? placedFields(layout.blocks) : []);
  // Fields the layout does not place come after it, one per row
  const rest: LayoutBlock[] = properties.filter((p) => !placed.has(p.name) && !p.hidden).map((p) => ({ row: [{ field: p.name, span: GRID }] }));
  const blocks: LayoutBlock[] = [...(layout?.blocks ?? []), ...rest];
  const env: Env = { ctx: isRoot ? ctx : { ...ctx, designer: undefined }, byName };

  return (
    <div className={`form-layout-container${env.ctx.designer ? ' form-design-mode' : ''}`}>
      {!isRoot && title && (
        <Typography variant="subtitle2" gutterBottom>
          {title}
        </Typography>
      )}
      {description}
      <Blocks blocks={blocks} path={[]} env={env} />
    </div>
  );
}

export type { ReactNode };
