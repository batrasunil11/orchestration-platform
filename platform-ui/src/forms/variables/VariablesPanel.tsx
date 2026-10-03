// The variables a form can see: derived from the process models (and from the history of real cases),
// with where each one is set, whether it exists by the time this form is shown, how this form uses it,
// and the sample value the canvas and Test mode use. Rows offer to place the variable on the form.
import { useMemo, useState } from 'react';
import { Alert, Box, Checkbox, Chip, FormControlLabel, IconButton, Menu, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import CheckIcon from '@mui/icons-material/Check';
import ScheduleIcon from '@mui/icons-material/Schedule';
import { SelectProp } from '../../modeler/properties/fields';
import type { FormDefinition } from '../../usecases/catalog';
import { allFields, type DataFieldType, type FormSpec } from '../fieldModel';
import { SOURCE_LABELS, formReads, usagesOf, type FormUsage, type ProcessCatalog, type VariableInfo, type VariableType } from './variableCatalog';
import type { ObservedVariable } from './useVariableCatalog';

export const TYPE_LABELS: Record<VariableType, string> = { text: 'text', number: 'number', yesNo: 'yes/no', date: 'date', list: 'list', table: 'table', object: 'structure', unknown: '?' };

/** Field type for a new field bound to a variable of a type */
export const fieldTypeFor = (type: VariableType): DataFieldType => (type === 'number' ? 'number' : type === 'yesNo' ? 'boolean' : type === 'date' ? 'date' : type === 'table' ? 'table' : type === 'list' ? 'multiselect' : 'text');

interface VariablesPanelProps {
  spec: FormSpec;
  definition: FormDefinition;
  catalogs: Map<string, ProcessCatalog>;
  forms: FormDefinition[];
  loading: boolean;
  /** Which use of the form the panel looks at; null = pick */
  usage: FormUsage | null;
  onUsage: (usage: FormUsage | null) => void;
  observed: ObservedVariable[];
  /** Sample values in force and the author's overrides */
  samples: Record<string, unknown>;
  onSample: (name: string, value: unknown) => void;
  onAddDisplay: (name: string) => void;
  onAddCaseDetail: (name: string) => void;
  onAddField: (name: string, type: VariableType) => void;
}

/** "12", "true", "\"x\"", "[1,2]" -> typed value; anything else stays text */
export function parseSample(text: string): unknown {
  const t = text.trim();
  if (t === '') return undefined;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (/^[[{"]/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  }
  return t;
}

const showSample = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function VariablesPanel({ spec, definition, catalogs, forms, loading, usage, onUsage, observed, samples, onSample, onAddDisplay, onAddCaseDetail, onAddField }: VariablesPanelProps) {
  const [search, setSearch] = useState('');
  const [onlyHere, setOnlyHere] = useState(false);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; variable: VariableInfo } | null>(null);
  const [browseKey, setBrowseKey] = useState<string>('');

  const usages = useMemo(() => usagesOf(spec.key, catalogs, [...forms.filter((f) => f.key !== spec.key), definition]), [spec.key, catalogs, forms, definition]);
  const current = usage ?? usages[0] ?? null;
  const catalog = current ? catalogs.get(current.processKey) : browseKey ? catalogs.get(browseKey) : null;
  const available = current ? (current.elementId ? new Set(catalog?.availableAt[current.elementId] ?? []) : new Set<string>()) : null;
  const writes = useMemo(() => new Map(allFields(spec.blocks).map((f) => [f.name, f])), [spec]);
  const reads = useMemo(() => new Set(formReads(definition)), [definition]);
  const observedByName = useMemo(() => new Map(observed.map((o) => [o.name, o])), [observed]);

  // Everything the catalogue knows plus what only history shows plus what this form itself introduces
  const rows: VariableInfo[] = useMemo(() => {
    const byName = new Map<string, VariableInfo>((catalog?.variables ?? []).map((v) => [v.name, { ...v }]));
    observed.forEach((o) => {
      if (!byName.has(o.name)) byName.set(o.name, { name: o.name, type: observedType(o.type), sources: [], readBy: [] });
    });
    writes.forEach((f, name) => {
      if (!byName.has(name)) byName.set(name, { name, type: 'unknown', sources: [], readBy: [] });
    });
    reads.forEach((name) => {
      if (!byName.has(name)) byName.set(name, { name, type: 'unknown', sources: [], readBy: [] });
    });
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, observed, writes, reads]);

  const filtered = rows.filter((v) => (!search || v.name.toLowerCase().includes(search.toLowerCase())) && (!onlyHere || !available || available.has(v.name) || writes.has(v.name)));

  const problems: string[] = [];
  if (current?.elementId && available) {
    reads.forEach((name) => {
      if (!available.has(name) && !writes.has(name) && !observedByName.has(name)) problems.push(`"${name}" is shown or used in a rule here, but nothing sets it before "${current.step}".`);
    });
  }
  writes.forEach((f, name) => {
    const known = catalog?.variables.find((v) => v.name === name);
    const fieldType: VariableType = f.type === 'number' ? 'number' : f.type === 'boolean' ? 'yesNo' : f.type === 'date' ? 'date' : f.type === 'multiselect' ? 'list' : f.type === 'table' ? 'table' : 'text';
    if (known && known.type !== 'unknown' && known.type !== fieldType && !(known.type === 'text' && fieldType === 'text')) {
      const other = known.sources.find((s) => !(current?.elementId && s.elementId === current.elementId));
      if (other) problems.push(`Field "${name}" is ${TYPE_LABELS[fieldType]} here but ${TYPE_LABELS[known.type]} where ${SOURCE_LABELS[other.kind].toLowerCase()} "${other.step}" sets it.`);
    }
  });

  return (
    <Stack spacing={1} sx={{ height: '100%', minHeight: 0 }} data-testid="variables-panel">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="subtitle2">Variables</Typography>
        {usages.length > 0 ? (
          <Box sx={{ minWidth: 300 }}>
            <SelectProp
              label="Seen from"
              value={current ? `${current.processKey}:${current.elementId ?? ''}` : ''}
              options={usages.map((u) => ({ value: `${u.processKey}:${u.elementId ?? ''}`, label: u.elementId ? `${u.step} · ${u.processName}` : `Start of ${u.processName}` }))}
              onChange={(v) => onUsage(usages.find((u) => `${u.processKey}:${u.elementId ?? ''}` === v) ?? null)}
            />
          </Box>
        ) : (
          <>
            <Typography variant="caption" color="text.secondary">
              {loading ? 'Reading the process models…' : 'No process uses this form yet. Browse the variables of a process:'}
            </Typography>
            <Box sx={{ minWidth: 240 }}>
              <SelectProp label="Process" value={browseKey} options={[...catalogs.values()].map((c) => ({ value: c.processKey, label: c.processName, hint: c.processKey }))} onChange={setBrowseKey} emptyLabel="Choose a process" />
            </Box>
          </>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <TextField size="small" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ width: 160 }} slotProps={{ htmlInput: { 'aria-label': 'search variables' } }} />
        {available && <FormControlLabel control={<Checkbox size="small" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} />} label={<Typography variant="caption">only what exists here</Typography>} />}
      </Stack>
      {problems.length > 0 && (
        <Alert severity="warning" sx={{ py: 0 }} data-testid="variable-problems">
          {problems.map((p) => (
            <Typography key={p} variant="caption" sx={{ display: 'block' }}>
              {p}
            </Typography>
          ))}
        </Alert>
      )}
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <Table size="small" stickyHeader sx={{ '& td, & th': { py: 0.25, px: 1, fontSize: 12.5 } }}>
          <TableHead>
            <TableRow>
              <TableCell>Variable</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Set by</TableCell>
              {available && <TableCell align="center">Exists here</TableCell>}
              <TableCell>This form</TableCell>
              <TableCell>Seen in cases</TableCell>
              <TableCell>Sample value</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((v) => {
              const field = writes.get(v.name);
              const seen = observedByName.get(v.name);
              const here = available ? available.has(v.name) : null;
              return (
                <TableRow key={v.name} hover data-testid={`variable-${v.name}`}>
                  <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{v.name}</TableCell>
                  <TableCell>{TYPE_LABELS[v.type]}</TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>
                    {v.sources.length ? (
                      v.sources.map((s) => `${SOURCE_LABELS[s.kind]} "${s.step}"`).join(' · ')
                    ) : seen ? (
                      <em>only seen in running cases</em>
                    ) : field ? (
                      <em>new: created when this form is submitted</em>
                    ) : (
                      <em>unknown</em>
                    )}
                  </TableCell>
                  {available && (
                    <TableCell align="center">
                      {here ? (
                        <Tooltip title="Set on some path before this step">
                          <CheckIcon fontSize="inherit" color="success" />
                        </Tooltip>
                      ) : field ? (
                        <Tooltip title="This form creates it">
                          <Typography variant="caption" color="text.secondary">
                            new
                          </Typography>
                        </Tooltip>
                      ) : (
                        <Tooltip title="Set later in the process, or never">
                          <ScheduleIcon fontSize="inherit" color="disabled" />
                        </Tooltip>
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    {field && <Chip size="small" label={`field: ${field.label}`} color="primary" variant="outlined" sx={{ height: 20, fontSize: 11 }} />}
                    {reads.has(v.name) && <Chip size="small" label="shown / in a rule" variant="outlined" sx={{ height: 20, fontSize: 11, ml: field ? 0.5 : 0 }} />}
                  </TableCell>
                  <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{seen ? `${seen.seenIn} of ${seen.cases}` : '—'}</TableCell>
                  <TableCell sx={{ minWidth: 160 }}>
                    {!field && (
                      <TextField
                        size="small"
                        variant="standard"
                        value={showSample(samples[v.name])}
                        placeholder={seen?.sample !== undefined && seen?.sample !== null ? showSample(seen.sample) : 'sample'}
                        onChange={(e) => onSample(v.name, parseSample(e.target.value))}
                        fullWidth
                        slotProps={{ htmlInput: { 'aria-label': `sample ${v.name}`, style: { fontSize: 12.5, fontFamily: 'monospace' } } }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" aria-label={`actions for ${v.name}`} onClick={(e) => setMenu({ anchor: e.currentTarget, variable: v })}>
                      <MoreHorizIcon fontSize="inherit" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} sx={{ color: 'text.secondary' }}>
                  {loading ? 'Reading the process models…' : 'Nothing to show.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Box>
      <Menu open={menu !== null} anchorEl={menu?.anchor} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            onAddDisplay(menu!.variable.name);
            setMenu(null);
          }}
        >
          Show as a read-only value
        </MenuItem>
        <MenuItem
          onClick={() => {
            onAddCaseDetail(menu!.variable.name);
            setMenu(null);
          }}
        >
          Add to the case details above the form
        </MenuItem>
        <MenuItem
          disabled={menu ? writes.has(menu.variable.name) : true}
          onClick={() => {
            onAddField(menu!.variable.name, menu!.variable.type);
            setMenu(null);
          }}
        >
          Add a field that edits it
        </MenuItem>
      </Menu>
    </Stack>
  );
}

function observedType(engineType: string): VariableType {
  switch (engineType) {
    case 'string':
      return 'text';
    case 'integer':
    case 'long':
    case 'double':
    case 'short':
      return 'number';
    case 'boolean':
      return 'yesNo';
    case 'date':
    case 'localDate':
      return 'date';
    case 'json':
      return 'object';
    default:
      return 'unknown';
  }
}
