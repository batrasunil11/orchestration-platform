import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { ModelVersion } from '@orchestration/client';
import { client } from '../client';
import { loadForms } from '../forms/formsStore';
import { DEPLOY_ORDER, USE_CASES } from '../usecases/catalog';
import { useProject } from '../project/ProjectContext';
import { filterGroups, groupModels, type ModelFilter } from './modelGroups';

interface ModelsPageProps {
  /** Opens a model in its editor (Process, Rules or Forms tab) */
  onOpen: (type: ModelVersion['type'], key: string) => void;
}

const FILTERS: { value: ModelFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'BPMN', label: 'Processes' },
  { value: 'DMN', label: 'Rules tables' },
  { value: 'FORM', label: 'Forms' },
  { value: 'DASHBOARD', label: 'Dashboards' }
];

const TYPE_LABEL: Record<string, string> = { BPMN: 'Process', DMN: 'Rules', FORM: 'Form', DASHBOARD: 'Dashboard', CMMN: 'Case' };
const TYPE_COLOUR: Record<string, 'default' | 'primary' | 'secondary' | 'info'> = { BPMN: 'default', DMN: 'primary', FORM: 'secondary', DASHBOARD: 'info' };

/** Versions listed under a model before "and N older" */
const SHOWN_VERSIONS = 25;

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

// The model registry of the project: one row per model with its versions underneath, uploads, and the demo content
export function ModelsPage({ onOpen }: ModelsPageProps) {
  const { project, can } = useProject();
  const fileInput = useRef<HTMLInputElement>(null);
  const [models, setModels] = useState<ModelVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [filter, setFilter] = useState<ModelFilter>('ALL');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [demoOpen, setDemoOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setModels(await client.models.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, project.key]);

  const groups = useMemo(() => groupModels(models), [models]);
  const shown = useMemo(() => filterGroups(groups, filter, search), [groups, filter, search]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.value, filterGroups(groups, f.value, '').length])) as Record<ModelFilter, number>, [groups]);
  const drafts = groups.filter((g) => g.draft).length;

  const deployAll = async () => {
    setBusy(true);
    setLog([]);
    for (const model of DEPLOY_ORDER) {
      try {
        const version =
          model.type === 'FORM'
            ? (await client.forms.publish(JSON.parse(model.xml))).version
            : model.type === 'DMN'
              ? (await client.models.deployDecision(model.fileName, model.xml)).model.version
              : (await client.models.deployProcess(model.fileName, model.xml)).version;
        setLog((l) => [...l, `${model.type} ${model.key}: ${model.type === 'FORM' ? 'published' : 'deployed'} version ${version}`]);
      } catch (e) {
        setLog((l) => [...l, `${model.type} ${model.key}: FAILED - ${e instanceof Error ? e.message : String(e)}`]);
      }
    }
    setBusy(false);
    await Promise.all([refresh(), loadForms(true)]);
  };

  /** Files made in another tool land here as drafts; the editor opens them from the registry */
  const upload = async (files: File[]) => {
    setBusy(true);
    setLog([]);
    for (const file of files) {
      try {
        const saved = await client.models.saveDraft(await file.text(), file.name);
        setLog((l) => [...l, `${file.name}: saved as draft of ${saved.type} "${saved.name || saved.key}" (${saved.key})`]);
      } catch (e) {
        setLog((l) => [...l, `${file.name}: FAILED - ${e instanceof Error ? e.message : String(e)}`]);
      }
    }
    setBusy(false);
    await refresh();
  };

  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const mayAuthor = can('EDIT_PROCESSES') || can('EDIT_RULES') || can('EDIT_FORMS');

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">Models of {project.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            Every process, rules table, form and dashboard of this project, with its versions and drafts. Deploying never changes running cases.
          </Typography>
        </Stack>
        <Tooltip title={mayAuthor ? 'BPMN, DMN or form files made in another tool, saved as drafts' : 'Your role cannot add models'}>
          <span>
            <Button variant="outlined" onClick={() => fileInput.current?.click()} disabled={busy || !mayAuthor}>
              Upload files
            </Button>
          </span>
        </Tooltip>
        <input
          ref={fileInput}
          type="file"
          accept=".bpmn,.dmn,.xml,.bpmn20.xml,.json"
          multiple
          hidden
          data-testid="upload-models"
          onChange={(e) => {
            // Copy the list first: resetting the input empties its FileList
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) upload(files);
          }}
        />
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {log.length > 0 && (
        <Alert severity={log.some((l) => l.includes('FAILED')) ? 'warning' : 'success'} onClose={() => setLog([])}>
          {log.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </Alert>
      )}

      <Paper variant="outlined">
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', px: 1, borderBottom: 1, borderColor: 'divider' }}>
          <Tabs value={filter} onChange={(_, v) => setFilter(v as ModelFilter)} sx={{ flexGrow: 1 }} data-testid="models-filter">
            {FILTERS.map((f) => (
              <Tab key={f.value} value={f.value} label={`${f.label} (${counts[f.value]})`} />
            ))}
          </Tabs>
          {drafts > 0 && <Chip size="small" color="warning" label={`${drafts} draft${drafts > 1 ? 's' : ''}`} />}
          <TextField size="small" placeholder="Search by name or key" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ width: 260, my: 1 }} slotProps={{ htmlInput: { 'aria-label': 'Search models' } }} />
        </Stack>
        <Table size="small" data-testid="registry-table">
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 36 }} />
              <TableCell>Model</TableCell>
              <TableCell>Type</TableCell>
              <TableCell align="right">Version</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Last saved</TableCell>
              <TableCell>By</TableCell>
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((g) => {
              const id = `${g.type}:${g.key}`;
              const expanded = open.has(id);
              const rows: ReactNode[] = [
                <TableRow key={id} hover data-testid={`model-row-${g.key}`} sx={{ '& > td': { borderBottom: expanded ? 0 : undefined } }}>
                  <TableCell sx={{ pr: 0 }}>
                    <IconButton size="small" aria-label={`${expanded ? 'collapse' : 'expand'} ${g.key}`} onClick={() => toggle(id)} disabled={g.versions.length === 0}>
                      {expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
                    </IconButton>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {g.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                      {g.key}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={TYPE_LABEL[g.type] ?? g.type} color={TYPE_COLOUR[g.type] ?? 'default'} variant="outlined" />
                  </TableCell>
                  <TableCell align="right">{g.latest ? `${g.latest.version}${g.versions.length > 1 ? ` of ${g.versions.length}` : ''}` : '—'}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5}>
                      {g.latest && <Chip size="small" label={g.type === 'FORM' || g.type === 'DASHBOARD' ? 'Published' : 'Deployed'} color="success" variant="outlined" />}
                      {g.draft && <Chip size="small" label="Draft" color="warning" />}
                    </Stack>
                  </TableCell>
                  <TableCell>{when(g.updatedAt)}</TableCell>
                  <TableCell>{(g.draft ?? g.latest)?.author ?? '—'}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {g.type !== 'DASHBOARD' && (
                      <Tooltip title="Open in the editor">
                        <IconButton size="small" aria-label={`open ${g.key}`} onClick={() => onOpen(g.type, g.key)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    {g.latest && (
                      <Tooltip title="Download the latest file">
                        <IconButton size="small" aria-label={`download ${g.key} ${g.latest.version}`} component="a" href={client.models.sourceUrl(g.latest.id)} download={g.latest.fileName}>
                          <DownloadIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </TableCell>
                </TableRow>
              ];
              rows.push(
                <TableRow key={`${id}:versions`}>
                  <TableCell colSpan={8} sx={{ p: 0, borderBottom: expanded ? undefined : 0 }}>
                    <Collapse in={expanded} unmountOnExit>
                      <Box sx={{ px: 2, py: 1, bgcolor: 'action.hover' }}>
                        <Table size="small" data-testid={`versions-${g.key}`}>
                          <TableBody>
                            {g.draft && (
                              <TableRow>
                                <TableCell sx={{ width: 90 }}>Draft</TableCell>
                                <TableCell>{when(g.draft.createdAt)}</TableCell>
                                <TableCell>{g.draft.author ?? '—'}</TableCell>
                                <TableCell>{g.draft.fileName}</TableCell>
                                <TableCell align="right" />
                              </TableRow>
                            )}
                            {g.versions.slice(0, SHOWN_VERSIONS).map((v) => (
                              <TableRow key={v.id}>
                                <TableCell sx={{ width: 90 }}>Version {v.version}</TableCell>
                                <TableCell>{when(v.createdAt)}</TableCell>
                                <TableCell>{v.author ?? '—'}</TableCell>
                                <TableCell>{v.fileName}</TableCell>
                                <TableCell align="right">
                                  <Tooltip title="Download this version">
                                    <IconButton size="small" aria-label={`download ${v.key} ${v.version}`} component="a" href={client.models.sourceUrl(v.id)} download={v.fileName}>
                                      <DownloadIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                </TableCell>
                              </TableRow>
                            ))}
                            {g.versions.length > SHOWN_VERSIONS && (
                              <TableRow>
                                <TableCell colSpan={5}>
                                  <Typography variant="caption" color="text.secondary">
                                    … and {g.versions.length - SHOWN_VERSIONS} older version{g.versions.length - SHOWN_VERSIONS === 1 ? '' : 's'}.
                                  </Typography>
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </Box>
                    </Collapse>
                  </TableCell>
                </TableRow>
              );
              return rows;
            })}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={8}>
                  <Typography variant="body2" color="text.secondary">
                    {groups.length === 0 ? 'Nothing in this project yet. Create a process, a rules table or a form in its editor, upload files, or load the demo content below.' : 'Nothing matches.'}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>

      <Paper variant="outlined">
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', px: 2, py: 1 }}>
          <IconButton size="small" onClick={() => setDemoOpen((o) => !o)} aria-label="demo content">
            {demoOpen ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
          <Stack sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle1">Demo content</Typography>
            <Typography variant="body2" color="text.secondary">
              The four use cases the platform ships with. Loading them deploys {DEPLOY_ORDER.length} models into this project (new versions when they already exist).
            </Typography>
          </Stack>
          <Tooltip title={can('MANAGE_PROJECTS') ? '' : 'Only an administrator loads the demo content'}>
            <span>
              <Button variant="contained" onClick={deployAll} disabled={busy || !can('MANAGE_PROJECTS')} data-testid="deploy-demo">
                {busy ? 'Working…' : 'Load the demo models into this project'}
              </Button>
            </span>
          </Tooltip>
        </Stack>
        <Collapse in={demoOpen} unmountOnExit>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ p: 2, pt: 0 }}>
            {USE_CASES.map((u) => (
              <Paper key={u.id} variant="outlined" sx={{ p: 2, flex: 1 }}>
                <Typography variant="subtitle1">{u.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {u.summary}
                </Typography>
                <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {u.processes.map((p) => (
                    <Chip key={p.key} size="small" label={`process: ${p.name}`} onClick={() => onOpen('BPMN', p.key)} />
                  ))}
                  {u.decisions.map((d) => (
                    <Chip key={d.key} size="small" color="primary" variant="outlined" label={`rules: ${d.name}`} onClick={() => onOpen('DMN', d.key)} />
                  ))}
                  {u.forms.map((f) => (
                    <Chip key={f.key} size="small" color="secondary" variant="outlined" label={`form: ${f.title}`} onClick={() => onOpen('FORM', f.key)} />
                  ))}
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Collapse>
      </Paper>
    </Stack>
  );
}
