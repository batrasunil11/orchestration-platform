// Dashboard settings of a process: the statuses in business words (by step or by a value), which case data
// fields are columns and filters, the charts, the default view. A form with a live preview; Save publishes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useParams } from 'react-router';
import { ApiError, type DashboardChart, type DashboardColumn, type DashboardConfig, type DashboardFilter, type DashboardStatus, type DashboardTemplate } from '@orchestration/client';
import { ProcessDashboard, TEMPLATES, defaultConfig, fieldLabel, withDefaults } from '@orchestration/dashboard';
import { client } from '../client';
import { catalogForXml } from '../forms/variables/useVariableCatalog';
import { useProject, useProjectPath } from '../project/ProjectContext';
import { viewerOf } from '../tasks/InboxPage';

const COLOURS: NonNullable<DashboardStatus['colour']>[] = ['default', 'primary', 'secondary', 'info', 'success', 'warning', 'error'];
const COLUMN_TYPES: { value: NonNullable<DashboardColumn['type']>; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'amount', label: 'Amount' },
  { value: 'date', label: 'Date' },
  { value: 'dateTime', label: 'Date and time' },
  { value: 'boolean', label: 'Yes / no' }
];
const CHARTS: { value: DashboardChart['kind']; label: string; needsField?: boolean }[] = [{ value: 'outcome', label: 'Cases by a field (an outcome such as the decision)', needsField: true }];

const idFromLabel = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'status';

interface Step {
  id: string;
  name: string;
}

export function DashboardSettingsPage() {
  const { processKey = '' } = useParams();
  const { persona, can } = useProject();
  const navigate = useNavigate();
  const path = useProjectPath();
  const [config, setConfig] = useState<DashboardConfig | null>(null);
  const [published, setPublished] = useState<DashboardConfig | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [processName, setProcessName] = useState(processKey);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = can('EDIT_DASHBOARDS');

  // What exists: the published settings, the steps of the process, the fields its cases carry
  const load = useCallback(async () => {
    const [saved, xml, observed, definitions] = await Promise.all([
      client.dashboards.get(processKey).catch(() => null),
      client.models.latestSource('BPMN', processKey).catch(() => null),
      client.models.observedVariables(processKey).catch(() => []),
      client.cases.definitions().catch(() => [])
    ]);
    setPublished(saved);
    setConfig(withDefaults(saved, processKey));
    setProcessName(definitions.find((d) => d.key === processKey)?.name ?? processKey);
    const names = new Set(observed.map((v) => v.name));
    if (xml) {
      const catalog = await catalogForXml(xml).catch(() => null);
      catalog?.variables.forEach((v) => names.add(v.name));
      setSteps((catalog?.steps ?? []).filter((s) => /Task|SubProcess|CallActivity/.test(s.type)).map((s) => ({ id: s.id, name: s.name || s.id })));
    }
    setFields([...names].sort());
  }, [processKey]);
  useEffect(() => {
    void load();
  }, [load]);

  const update = (patch: Partial<DashboardConfig>) => setConfig((c) => (c ? { ...c, ...patch } : c));
  const dirty = useMemo(() => JSON.stringify({ ...(config ?? {}), version: undefined }) !== JSON.stringify({ ...withDefaults(published, processKey), version: undefined }), [config, published, processKey]);

  const save = async () => {
    if (!config) return;
    setBusy(true);
    setMessage(null);
    try {
      const { version: _v, ...body } = config;
      const saved = await client.dashboards.publish({ ...body, title: body.title?.trim() || processName });
      setMessage({ ok: true, text: `Dashboard settings published as version ${saved.version}. Every dashboard of ${processName} follows them now.` });
      await load();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!config) return <Typography color="text.secondary">Loading…</Typography>;
  const fieldOptions = fields;

  return (
    <Stack spacing={2} data-testid="dashboard-settings-page">
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <IconButton onClick={() => navigate(path(`dashboard/${encodeURIComponent(processKey)}`))} aria-label="back to the dashboard">
          <ArrowBackIcon />
        </IconButton>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">
            Dashboard settings · {processName}
            {published?.version && <Chip size="small" variant="outlined" label={`version ${published.version}`} sx={{ ml: 1 }} />}
            {dirty && <Chip size="small" color="warning" label="unsaved changes" sx={{ ml: 1 }} />}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            How every dashboard of this process reads: statuses in business words, which case data to show and filter by, which view opens first. The preview below follows as you type.
          </Typography>
        </Stack>
        <Button variant="outlined" onClick={() => setConfig(withDefaults(published, processKey))} disabled={!dirty || busy}>
          Discard changes
        </Button>
        <Tooltip title={editable ? '' : 'Your role cannot edit dashboard settings'}>
          <span>
            <Button variant="contained" onClick={() => void save()} disabled={!editable || busy || !dirty} data-testid="save-dashboard">
              {busy ? 'Working…' : 'Publish'}
            </Button>
          </span>
        </Tooltip>
      </Stack>
      {message && (
        <Alert severity={message.ok ? 'success' : 'error'} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Paper variant="outlined" sx={{ p: 2, flex: '0 0 460px', maxWidth: 520 }}>
          <Stack spacing={2.5} divider={<Divider />}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1">The dashboard</Typography>
              <TextField size="small" label="Title" value={config.title ?? ''} onChange={(e) => update({ title: e.target.value })} placeholder={processName} fullWidth />
              <TextField select size="small" label="View that opens first" value={config.defaultTemplate ?? 'operations'} onChange={(e) => update({ defaultTemplate: e.target.value as DashboardTemplate })} fullWidth helperText={TEMPLATES.find((t) => t.value === (config.defaultTemplate ?? 'operations'))?.description}>
                {TEMPLATES.map((t) => (
                  <MenuItem key={t.value} value={t.value}>
                    {t.label}
                  </MenuItem>
                ))}
              </TextField>
              <Autocomplete multiple freeSolo size="small" options={fieldOptions} value={config.subject} onChange={(_, v) => update({ subject: v })} renderInput={(params) => <TextField {...params} label="Subject: what names a case" helperText="Tried in order; the first field a case has is shown as its name." />} />
            </Stack>

            <Stack spacing={1.5}>
              <Stack direction="row" sx={{ alignItems: 'center' }}>
                <Typography variant="subtitle1" sx={{ flexGrow: 1 }}>
                  Statuses in business words
                </Typography>
                <Button size="small" startIcon={<AddIcon />} onClick={() => update({ statuses: [...config.statuses, { id: `status-${config.statuses.length + 1}`, label: '', colour: 'info', when: { steps: [] } }] })} data-testid="add-status">
                  Add a status
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                A case gets the first status that matches: by the step it is on, or by a value in its data. Cases with no match keep the engine&apos;s words (waiting on a person, running, completed).
              </Typography>
              {config.statuses.map((s, i) => (
                <StatusEditor
                  key={i}
                  status={s}
                  steps={steps}
                  fields={fieldOptions}
                  onChange={(next) => {
                    // ids stay unique: a second "In review" becomes in-review-2
                    const taken = config.statuses.filter((_, j) => j !== i).map((x) => x.id);
                    let id = next.id;
                    for (let n = 2; taken.includes(id); n++) id = `${next.id}-${n}`;
                    update({ statuses: config.statuses.map((x, j) => (j === i ? { ...next, id } : x)) });
                  }}
                  onRemove={() => update({ statuses: config.statuses.filter((_, j) => j !== i) })}
                />
              ))}
            </Stack>

            <Stack spacing={1.5}>
              <Typography variant="subtitle1">Columns</Typography>
              <Autocomplete
                multiple
                freeSolo
                size="small"
                options={fieldOptions.filter((f) => !config.columns.some((c) => c.field === f))}
                value={config.columns.map((c) => c.field)}
                onChange={(_, v) => update({ columns: v.map((field) => config.columns.find((c) => c.field === field) ?? { field, label: fieldLabel(field) }) })}
                renderInput={(params) => <TextField {...params} label="Case data shown as columns" helperText="After the standard ones (subject, status, step, who, due, started)." />}
              />
              {config.columns.map((c, i) => (
                <Stack key={c.field} direction="row" spacing={1}>
                  <TextField size="small" label={`Label of ${c.field}`} value={c.label ?? ''} onChange={(e) => update({ columns: config.columns.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} sx={{ flex: 1 }} />
                  <TextField select size="small" label="Shown as" value={c.type ?? 'text'} onChange={(e) => update({ columns: config.columns.map((x, j) => (j === i ? { ...x, type: e.target.value as DashboardColumn['type'] } : x)) })} sx={{ width: 150 }}>
                    {COLUMN_TYPES.map((t) => (
                      <MenuItem key={t.value} value={t.value}>
                        {t.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
              ))}
            </Stack>

            <Stack spacing={1.5}>
              <Typography variant="subtitle1">Filters</Typography>
              <Autocomplete
                multiple
                freeSolo
                size="small"
                options={fieldOptions.filter((f) => !config.filters.some((c) => c.field === f))}
                value={config.filters.map((f) => f.field)}
                onChange={(_, v) => update({ filters: v.map((field) => config.filters.find((f) => f.field === field) ?? { field, label: fieldLabel(field), type: 'choice' }) })}
                renderInput={(params) => <TextField {...params} label="Case data to filter by" helperText="A choice filter offers the values seen in the cases; a text filter matches what is typed." />}
              />
              {config.filters.map((f, i) => (
                <Stack key={f.field} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <TextField size="small" label={`Label of ${f.field}`} value={f.label ?? ''} onChange={(e) => update({ filters: config.filters.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} sx={{ flex: 1 }} />
                  <ToggleButtonGroup size="small" exclusive value={f.type ?? 'choice'} onChange={(_, v) => v && update({ filters: config.filters.map((x, j) => (j === i ? { ...x, type: v as DashboardFilter['type'] } : x)) })}>
                    <ToggleButton value="choice">Choice</ToggleButton>
                    <ToggleButton value="text">Text</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
              ))}
            </Stack>

            <Stack spacing={1.5}>
              <Stack direction="row" sx={{ alignItems: 'center' }}>
                <Typography variant="subtitle1" sx={{ flexGrow: 1 }}>
                  Extra charts (Analytics view)
                </Typography>
                <Button size="small" startIcon={<AddIcon />} onClick={() => update({ charts: [...(config.charts ?? []), { kind: 'outcome', field: '', label: '' }] })}>
                  Add a chart
                </Button>
              </Stack>
              {(config.charts ?? []).map((c, i) => (
                <Stack key={i} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <TextField select size="small" label="Chart" value={c.kind} onChange={(e) => update({ charts: (config.charts ?? []).map((x, j) => (j === i ? { ...x, kind: e.target.value as DashboardChart['kind'] } : x)) })} sx={{ flex: 1.4 }}>
                    {CHARTS.map((k) => (
                      <MenuItem key={k.value} value={k.value}>
                        {k.label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Autocomplete freeSolo size="small" options={fieldOptions} value={c.field ?? ''} onInputChange={(_, v) => update({ charts: (config.charts ?? []).map((x, j) => (j === i ? { ...x, field: v } : x)) })} renderInput={(params) => <TextField {...params} label="Field" />} sx={{ flex: 1 }} />
                  <IconButton size="small" onClick={() => update({ charts: (config.charts ?? []).filter((_, j) => j !== i) })} aria-label="remove chart">
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
          </Stack>
        </Paper>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
            Preview · {TEMPLATES.find((t) => t.value === (config.defaultTemplate ?? 'operations'))?.label}
          </Typography>
          <ProcessDashboard key={config.defaultTemplate} processKey={processKey} template={config.defaultTemplate ?? 'operations'} config={config} viewer={viewerOf(persona)} every={0} />
        </Box>
      </Stack>
    </Stack>
  );
}

function StatusEditor({ status, steps, fields, onChange, onRemove }: { status: DashboardStatus; steps: Step[]; fields: string[]; onChange: (s: DashboardStatus) => void; onRemove: () => void }) {
  const by: 'steps' | 'variable' = status.when.variable ? 'variable' : 'steps';
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="status-editor">
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            size="small"
            label="Status"
            value={status.label}
            onChange={(e) => onChange({ ...status, label: e.target.value, id: status.id.startsWith('status-') || status.id === idFromLabel(status.label) ? idFromLabel(e.target.value) || status.id : status.id })}
            sx={{ flex: 1 }}
            placeholder="In review"
            slotProps={{ htmlInput: { 'data-testid': 'status-label' } }}
          />
          <TextField select size="small" label="Colour" value={status.colour ?? 'info'} onChange={(e) => onChange({ ...status, colour: e.target.value as DashboardStatus['colour'] })} sx={{ width: 130 }}>
            {COLOURS.map((c) => (
              <MenuItem key={c} value={c}>
                <Chip size="small" color={c} label={c} />
              </MenuItem>
            ))}
          </TextField>
          <IconButton size="small" onClick={onRemove} aria-label={`remove status ${status.label}`}>
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Stack>
        <ToggleButtonGroup size="small" exclusive value={by} onChange={(_, v) => v && onChange({ ...status, when: v === 'steps' ? { steps: status.when.steps ?? [] } : { variable: { name: '', equals: '' } } })}>
          <ToggleButton value="steps">When the case is on a step</ToggleButton>
          <ToggleButton value="variable">When a field has a value</ToggleButton>
        </ToggleButtonGroup>
        {by === 'steps' ? (
          <Autocomplete
            multiple
            size="small"
            options={steps}
            getOptionLabel={(s) => (typeof s === 'string' ? s : s.name)}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            value={(status.when.steps ?? []).map((id) => steps.find((s) => s.id === id) ?? { id, name: id })}
            onChange={(_, v) => onChange({ ...status, when: { steps: v.map((s) => s.id) } })}
            renderInput={(params) => <TextField {...params} label="Steps" placeholder="Pick steps" />}
            data-testid="status-steps"
          />
        ) : (
          <Stack direction="row" spacing={1}>
            <Autocomplete freeSolo size="small" options={fields} value={status.when.variable?.name ?? ''} onInputChange={(_, v) => onChange({ ...status, when: { variable: { name: v, equals: status.when.variable?.equals ?? '' } } })} renderInput={(params) => <TextField {...params} label="Field" />} sx={{ flex: 1 }} />
            <TextField size="small" label="Equals" value={String(status.when.variable?.equals ?? '')} onChange={(e) => onChange({ ...status, when: { variable: { name: status.when.variable?.name ?? '', equals: e.target.value } } })} sx={{ flex: 1 }} />
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

export { defaultConfig };
