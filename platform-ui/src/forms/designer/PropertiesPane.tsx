// The right-hand pane of the designer: settings of whatever is selected (a field, a display block, a
// section, a tab, a row), or the form's own settings when nothing is.
import { useState, type ReactNode } from 'react';
import { Box, Button, Chip, Divider, IconButton, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { SwitchProp, TextProp } from '../../modeler/properties/fields';
import { FieldEditor } from '../FieldEditor';
import { distributeRow, findNode, removeNode, updateBlock, updateCell } from '../blocks';
import { allFields, isDataField, nextId, typeLabel, type FieldSpec, type FormSpec, type RowSpec, type SectionSpec, type TabSpec, type TabsSpec } from '../fieldModel';
import { GRID } from '@orchestration/forms';
import type { Rules } from '@orchestration/forms';
import { RuleRow, type VariableOption } from './RuleEditor';

interface PropertiesPaneProps {
  spec: FormSpec;
  selectedId: string | null;
  onChange: (spec: FormSpec) => void;
  onSelect: (id: string | null) => void;
  variables: VariableOption[];
  scope: Record<string, unknown>;
  /** Shown when nothing is selected */
  formSettings: ReactNode;
}

function FieldProperties({ field, spec, onChange, variables, scope }: { field: FieldSpec; spec: FormSpec; onChange: (spec: FormSpec) => void; variables: VariableOption[]; scope: Record<string, unknown> }) {
  const [tab, setTab] = useState<'general' | 'rules' | 'validation'>('general');
  const update = (next: FieldSpec) => onChange({ ...spec, blocks: updateCell(spec.blocks, field.id, () => next) });
  const data = isDataField(field);
  const setRules = (rules: Rules | undefined) => update({ ...field, rules });
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Chip size="small" label={typeLabel(field.type)} />
        <Typography variant="subtitle2" sx={{ fontFamily: data ? 'monospace' : undefined, wordBreak: 'break-all' }}>
          {data ? field.name : field.label || typeLabel(field.type)}
        </Typography>
      </Stack>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="fullWidth" sx={{ minHeight: 36, '& .MuiTab-root': { minHeight: 36, textTransform: 'none', py: 0 } }}>
        <Tab value="general" label="General" />
        <Tab value="rules" label="Rules" />
        {data && <Tab value="validation" label="Validation" />}
      </Tabs>
      {tab === 'general' && <FieldEditor field={field} variables={variables} onChange={update} part="general" scope={scope} fieldNames={allFields(spec.blocks).map((f) => f.name)} />}
      {tab === 'validation' && <FieldEditor field={field} variables={variables} onChange={update} part="validation" />}
      {tab === 'rules' && (
        <Stack spacing={2} data-testid="rules-editor">
          <RuleRow name="visible" fixed={false} onFixed={() => {}} rules={field.rules} onRules={setRules} variables={variables} scope={scope} />
          {data && (
            <>
              <RuleRow name="required" fixed={field.required} onFixed={(required) => update({ ...field, required })} rules={field.rules} onRules={setRules} variables={variables} scope={scope} />
              <RuleRow name="readOnly" fixed={Boolean(field.readOnly)} onFixed={(readOnly) => update({ ...field, readOnly: readOnly || undefined })} rules={field.rules} onRules={setRules} variables={variables} scope={scope} />
              <RuleRow name="disabled" fixed={Boolean(field.disabled)} onFixed={(disabled) => update({ ...field, disabled: disabled || undefined })} rules={field.rules} onRules={setRules} variables={variables} scope={scope} />
            </>
          )}
          <Typography variant="caption" color="text.secondary">
            Conditions see the case variables and the values typed into this form. The canvas applies them to the sample values; Test mode applies them as you type.
          </Typography>
        </Stack>
      )}
    </Stack>
  );
}

function SectionProperties({ section, spec, onChange, variables, scope }: { section: SectionSpec; spec: FormSpec; onChange: (spec: FormSpec) => void; variables: VariableOption[]; scope: Record<string, unknown> }) {
  const update = (patch: Partial<SectionSpec>) => onChange({ ...spec, blocks: updateBlock(spec.blocks, section.id, (n) => ({ ...(n as SectionSpec), ...patch })) });
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Chip size="small" label="Section" />
        <Typography variant="subtitle2">{section.title}</Typography>
      </Stack>
      <TextProp label="Title" value={section.title} onCommit={(title) => update({ title })} />
      <TextProp label="Description" value={section.description} onCommit={(description) => update({ description: description || undefined })} helper="Optional line under the title." />
      <SwitchProp label="Can be collapsed" checked={Boolean(section.collapsible)} onChange={(collapsible) => update({ collapsible: collapsible || undefined, collapsed: collapsible ? section.collapsed : undefined })} />
      {section.collapsible && <SwitchProp label="Collapsed when the form opens" checked={Boolean(section.collapsed)} onChange={(collapsed) => update({ collapsed: collapsed || undefined })} />}
      <Divider />
      <RuleRow name="visible" fixed={false} onFixed={() => {}} rules={section.rules} onRules={(rules) => update({ rules })} variables={variables} scope={scope} />
    </Stack>
  );
}

function TabsProperties({ tabs, spec, onChange, onSelect }: { tabs: TabsSpec; spec: FormSpec; onChange: (spec: FormSpec) => void; onSelect: (id: string) => void }) {
  const update = (next: TabSpec[]) => onChange({ ...spec, blocks: updateBlock(spec.blocks, tabs.id, (n) => ({ ...(n as TabsSpec), tabs: next })) });
  const move = (i: number, d: number) => {
    const list = [...tabs.tabs];
    const [t] = list.splice(i, 1);
    list.splice(i + d, 0, t);
    update(list);
  };
  return (
    <Stack spacing={1.5}>
      <Chip size="small" label="Tabs" sx={{ alignSelf: 'flex-start' }} />
      <Typography variant="caption" color="text.secondary">
        Click a tab name to edit its settings. Drag rows into a tab on the canvas.
      </Typography>
      <Stack spacing={0.5}>
        {tabs.tabs.map((t, i) => (
          <Stack key={t.id} direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            <TextField
              size="small"
              value={t.label}
              onChange={(e) => update(tabs.tabs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              sx={{ flex: 1 }}
              slotProps={{ htmlInput: { 'aria-label': `tab ${i + 1} name` } }}
              onFocus={() => onSelect(t.id)}
            />
            <IconButton size="small" aria-label={`move tab ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUpwardIcon fontSize="inherit" />
            </IconButton>
            <IconButton size="small" aria-label={`move tab ${i + 1} down`} disabled={i === tabs.tabs.length - 1} onClick={() => move(i, 1)}>
              <ArrowDownwardIcon fontSize="inherit" />
            </IconButton>
            <IconButton size="small" aria-label={`remove tab ${i + 1}`} disabled={tabs.tabs.length === 1} onClick={() => update(tabs.tabs.filter((_, j) => j !== i))}>
              <DeleteOutlineIcon fontSize="inherit" />
            </IconButton>
          </Stack>
        ))}
      </Stack>
      <Button size="small" onClick={() => update([...tabs.tabs, { id: nextId('tab'), label: `Tab ${tabs.tabs.length + 1}`, blocks: [] }])} sx={{ alignSelf: 'flex-start' }}>
        + Add tab
      </Button>
    </Stack>
  );
}

function TabProperties({ tab, spec, onChange, variables, scope }: { tab: TabSpec; spec: FormSpec; onChange: (spec: FormSpec) => void; variables: VariableOption[]; scope: Record<string, unknown> }) {
  const update = (patch: Partial<TabSpec>) => onChange({ ...spec, blocks: updateBlock(spec.blocks, tab.id, (n) => ({ ...(n as TabSpec), ...patch })) });
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Chip size="small" label="Tab" />
        <Typography variant="subtitle2">{tab.label}</Typography>
      </Stack>
      <TextProp label="Name" value={tab.label} onCommit={(label) => update({ label })} />
      <Divider />
      <RuleRow name="visible" fixed={false} onFixed={() => {}} rules={tab.rules} onRules={(rules) => update({ rules })} variables={variables} scope={scope} />
    </Stack>
  );
}

function RowProperties({ row, spec, onChange, onSelect }: { row: RowSpec; spec: FormSpec; onChange: (spec: FormSpec) => void; onSelect: (id: string) => void }) {
  const used = row.cells.reduce((s, c) => s + c.span, 0);
  return (
    <Stack spacing={1.5}>
      <Chip size="small" label="Row" sx={{ alignSelf: 'flex-start' }} />
      <Typography variant="body2" color="text.secondary">
        {row.cells.length} {row.cells.length === 1 ? 'cell' : 'cells'}, {used} of {GRID} units used. Drag a cell's right edge to change its width.
      </Typography>
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {row.cells.map((c) => (
          <Chip key={c.id} size="small" variant="outlined" label={`${isDataField(c) ? c.name : typeLabel(c.type)} · ${c.span}`} onClick={() => onSelect(c.id)} sx={{ fontFamily: 'monospace', fontSize: 12 }} />
        ))}
      </Stack>
      <Button size="small" variant="outlined" onClick={() => onChange({ ...spec, blocks: distributeRow(spec.blocks, row.id) })} disabled={row.cells.length < 2} sx={{ alignSelf: 'flex-start' }}>
        Equal widths
      </Button>
      <Button size="small" color="error" onClick={() => onChange({ ...spec, blocks: removeNode(spec.blocks, row.id) })} sx={{ alignSelf: 'flex-start' }}>
        Remove row
      </Button>
    </Stack>
  );
}

export function PropertiesPane({ spec, selectedId, onChange, onSelect, variables, scope, formSettings }: PropertiesPaneProps) {
  const found = selectedId ? findNode(spec.blocks, selectedId) : null;
  return (
    <Box data-testid="field-editor">
      {!found ? (
        formSettings
      ) : !('kind' in found.node) && 'blocks' in found.node ? (
        <TabProperties tab={found.node} spec={spec} onChange={onChange} variables={variables} scope={scope} />
      ) : !('kind' in found.node) ? (
        <FieldProperties key={found.node.id} field={found.node} spec={spec} onChange={onChange} variables={variables} scope={scope} />
      ) : found.node.kind === 'row' ? (
        <RowProperties row={found.node} spec={spec} onChange={onChange} onSelect={onSelect} />
      ) : found.node.kind === 'section' ? (
        <SectionProperties section={found.node} spec={spec} onChange={onChange} variables={variables} scope={scope} />
      ) : (
        <TabsProperties tabs={found.node} spec={spec} onChange={onChange} onSelect={onSelect} />
      )}
    </Box>
  );
}
