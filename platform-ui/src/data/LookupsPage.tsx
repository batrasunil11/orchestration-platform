// Data sources: the lookups form controls pick from. Built-in lists and application.yml sources are shown
// read-only; sources defined here are saved in the platform. A REST source is tried against the real API
// before it is used: the reply is shown as it came, the field pickers are filled from it, and the mapped
// entries appear as a control would show them. The engine makes the call, with the headers configured here.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { type LookupDefinition, type LookupInfo, type LookupPreview } from '@orchestration/client';
import { client } from '../client';
import { useCan } from '../project/ProjectContext';

const EMPTY: LookupDefinition = { name: '', label: '', description: '', kind: 'rest', url: '', method: 'GET', headers: {}, itemsPath: '', valueField: '', labelField: '', parentField: '', cacheSeconds: 300, values: [] };

const PLACEHOLDERS = /\{([A-Za-z_][\w]*)}/g;
const parametersOf = (def: LookupDefinition) => [...new Set([...`${def.url ?? ''} ${def.body ?? ''}`.matchAll(PLACEHOLDERS)].map((m) => m[1]).filter((n) => !['q', 'parent', 'self'].includes(n)))];

const valuesText = (values: LookupDefinition['values']) => (values ?? []).map((v) => `${v.value}${v.label && v.label !== v.value ? ` | ${v.label}` : v.parent ? ' |' : ''}${v.parent ? ` | ${v.parent}` : ''}`).join('\n');
const parseValues = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [value, label, parent] = l.split('|').map((s) => s.trim());
      return { value, label: label || value, parent: parent || null };
    });

const headersText = (headers: Record<string, string> | undefined) => Object.entries(headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n');
const parseHeaders = (text: string) =>
  Object.fromEntries(
    text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes(':'))
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()])
  );

interface LookupsPageProps {
  /** Source to open first */
  initialName?: string;
  /** In the designer's dialog: offer to use the saved source */
  onUse?: (name: string) => void;
  compact?: boolean;
}

export function LookupsPage({ initialName, onUse, compact }: LookupsPageProps) {
  const mayEdit = useCan()('EDIT_DATA');
  const [infos, setInfos] = useState<LookupInfo[]>([]);
  const [selected, setSelected] = useState<string | null>(initialName ?? null);
  const [def, setDef] = useState<LookupDefinition | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<LookupPreview | null>(null);
  const [trying, setTrying] = useState(false);
  const [testQ, setTestQ] = useState('');
  const [testParams, setTestParams] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const refresh = useCallback(async (select?: string | null) => {
    const list = await client.lookups.list(true);
    setInfos(list);
    if (select !== undefined) setSelected(select);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setNotice(null);
    if (!selected) {
      setDef(null);
      return;
    }
    if (selected === '__new__') {
      setDef({ ...EMPTY });
      setDirty(false);
      return;
    }
    client.lookups.definition(selected)
      .then((d) => !cancelled && (setDef({ ...EMPTY, ...d, headers: d.headers ?? {}, values: d.values ?? [] }), setDirty(false)))
      .catch(() => !cancelled && setDef(null));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const info = infos.find((i) => i.name === selected);
  const editable = !def || def.source === undefined || def.source === 'saved' || selected === '__new__';
  const parameters = useMemo(() => (def ? parametersOf(def) : []), [def]);
  const update = (changes: Partial<LookupDefinition>) => {
    setDef((d) => (d ? { ...d, ...changes } : d));
    setDirty(true);
  };

  const tryIt = async () => {
    if (!def) return;
    setTrying(true);
    try {
      setPreview(await client.lookups.preview(def, testQ, testParams));
    } catch (e) {
      setPreview({ entries: [], count: 0, raw: null, keys: [], requestUrl: null, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setTrying(false);
    }
  };

  const save = async () => {
    if (!def) return;
    try {
      const saved = await client.lookups.save({ ...def, name: def.name.trim() });
      setNotice({ ok: true, text: `"${saved.label || saved.name}" saved. Controls can pick it now.` });
      setDirty(false);
      await refresh(saved.name);
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const remove = async () => {
    if (!def || selected === '__new__') return;
    try {
      await client.lookups.delete(def.name);
      await refresh(null);
      setNotice({ ok: true, text: `"${def.name}" deleted.` });
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const groups: { title: string; items: LookupInfo[] }[] = [
    { title: 'Defined here', items: infos.filter((i) => i.source === 'saved') },
    { title: 'From application.yml', items: infos.filter((i) => i.source === 'config') },
    { title: 'Built in', items: infos.filter((i) => i.source === 'built-in') }
  ];

  return (
    <Box sx={{ display: 'flex', height: '100%', minHeight: compact ? 560 : 0 }} data-testid="lookups-page">
      <Paper square variant="outlined" sx={{ width: 280, flexShrink: 0, borderWidth: '0 1px 0 0', overflow: 'auto' }}>
        <Stack direction="row" sx={{ alignItems: 'center', px: 1.5, pt: 1.5 }}>
          <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
            Data sources
          </Typography>
          <Button size="small" startIcon={<AddIcon />} onClick={() => setSelected('__new__')} disabled={!mayEdit} data-testid="new-lookup">
            New
          </Button>
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ px: 1.5, display: 'block' }}>
          Lists and APIs that drop-downs, autocompletes, trees and table columns pick from.
        </Typography>
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <Box key={g.title}>
                <Typography variant="overline" color="text.secondary" sx={{ px: 1.5, pt: 1, display: 'block' }}>
                  {g.title}
                </Typography>
                <List dense disablePadding>
                  {g.items.map((i) => (
                    <ListItemButton key={i.name} selected={selected === i.name} onClick={() => setSelected(i.name)} data-testid={`lookup-${i.name}`}>
                      <ListItemText primary={i.label} secondary={`${i.name} · ${i.kind === 'rest' ? 'API' : 'list'}${i.parameters.length ? ` · needs ${i.parameters.join(', ')}` : ''}`} slotProps={{ secondary: { sx: { fontFamily: 'monospace', fontSize: 11 } } }} />
                    </ListItemButton>
                  ))}
                </List>
              </Box>
            )
        )}
      </Paper>

      <Box sx={{ flex: 1, minWidth: 0, overflow: 'auto', p: 2 }}>
        {!def ? (
          <Stack spacing={1.5} sx={{ maxWidth: 760 }}>
            <Typography variant="h6">Where the options of a control come from</Typography>
            <Typography variant="body2">
              A control's options come from one of three places: a list <b>typed in the designer</b>, a <b>case variable</b> that a connector or an earlier step filled for this case
              (per-case data, chosen in the field's settings), or a <b>data source</b> defined here (master data shared by every form). Define a source once from an API or as a static list,
              try it, and every drop-down, autocomplete, tree or table column can pick it by name.
            </Typography>
            <Typography variant="body2">
              The engine makes the API call, server to server, with the headers configured here; the browser never sees the URL or the credentials. A URL may contain{' '}
              <code>{'{q}'}</code> for the text typed so far, <code>{'{parent}'}</code> for a hierarchy, and any other <code>{'{name}'}</code> as a parameter the control fills from a case variable or another field: that is how a dependent drop-down (the accounts of the chosen client) works.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Pick a source on the left to see how it is set up, or press New.
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ maxWidth: 980 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h6" sx={{ flexGrow: 1 }}>
                {selected === '__new__' ? 'New data source' : def.label || def.name}
              </Typography>
              {info && <Chip size="small" variant="outlined" label={info.source === 'built-in' ? 'built in' : info.source === 'config' ? 'application.yml' : 'saved'} />}
              {dirty && <Chip size="small" color="warning" label="unsaved changes" />}
              {editable && selected !== '__new__' && (
                <IconButton aria-label="delete data source" onClick={remove} size="small" disabled={!mayEdit}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              )}
              {onUse && selected !== '__new__' && !dirty && (
                <Button variant="outlined" onClick={() => onUse(def.name)}>
                  Use this source
                </Button>
              )}
              {editable && (
                <Button variant="contained" onClick={save} disabled={!mayEdit || !def.name.trim() || (def.kind === 'rest' && !def.url?.trim())} data-testid="save-lookup">
                  Save
                </Button>
              )}
            </Stack>
            {!editable && (
              <Alert severity="info" sx={{ py: 0 }}>
                {info?.source === 'built-in' ? 'A built-in list: use it as it is, or define your own under another name.' : 'Defined in application.yml: change it there (and restart), or copy its settings into a new source here.'}
              </Alert>
            )}
            {notice && (
              <Alert severity={notice.ok ? 'success' : 'error'} onClose={() => setNotice(null)} sx={{ py: 0 }}>
                {notice.text}
              </Alert>
            )}

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1.5}>
                  <TextField size="small" label="Name" value={def.name} onChange={(e) => update({ name: e.target.value })} disabled={!editable || selected !== '__new__'} helperText="Technical, used by the forms: letters, digits, _ or -" slotProps={{ input: { sx: { fontFamily: 'monospace' } } }} sx={{ width: 260 }} />
                  <TextField size="small" label="Label" value={def.label ?? ''} onChange={(e) => update({ label: e.target.value })} disabled={!editable} sx={{ flex: 1 }} />
                </Stack>
                <TextField size="small" label="Description" value={def.description ?? ''} onChange={(e) => update({ description: e.target.value })} disabled={!editable} helperText="Shown to the form designer when picking a source." />
                <ToggleButtonGroup size="small" exclusive value={def.kind} onChange={(_, v) => v && update({ kind: v })} disabled={!editable}>
                  <ToggleButton value="rest" sx={{ textTransform: 'none', px: 2 }}>
                    REST API
                  </ToggleButton>
                  <ToggleButton value="static" sx={{ textTransform: 'none', px: 2 }}>
                    Static list
                  </ToggleButton>
                </ToggleButtonGroup>

                {def.kind === 'static' ? (
                  <TextField
                    size="small"
                    label="Values, one per line"
                    multiline
                    minRows={6}
                    defaultValue={valuesText(def.values)}
                    key={`values-${selected}`}
                    onBlur={(e) => update({ values: parseValues(e.target.value) })}
                    disabled={!editable}
                    helperText="VALUE | Label | PARENT — the third part nests an entry under another (a hierarchy)."
                    slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
                  />
                ) : (
                  <>
                    <Stack direction="row" spacing={1.5}>
                      <TextField select size="small" label="Method" value={def.method ?? 'GET'} onChange={(e) => update({ method: e.target.value })} disabled={!editable} sx={{ width: 110 }}>
                        <MenuItem value="GET">GET</MenuItem>
                        <MenuItem value="POST">POST</MenuItem>
                      </TextField>
                      <TextField
                        size="small"
                        label="URL"
                        value={def.url ?? ''}
                        onChange={(e) => update({ url: e.target.value })}
                        disabled={!editable}
                        sx={{ flex: 1 }}
                        slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
                        helperText={
                          <>
                            <code>{'{q}'}</code> = text typed so far · <code>{'{parent}'}</code> = parent in a hierarchy · <code>{'{self}'}</code> = this engine · any other <code>{'{name}'}</code> = a parameter the control fills from the case
                            {parameters.length > 0 && (
                              <>
                                {' '}
                                — this URL needs: <b>{parameters.join(', ')}</b>
                              </>
                            )}
                          </>
                        }
                      />
                    </Stack>
                    {def.method === 'POST' && (
                      <TextField size="small" label="Body (JSON, same placeholders)" multiline minRows={2} value={def.body ?? ''} onChange={(e) => update({ body: e.target.value })} disabled={!editable} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
                    )}
                    <TextField
                      size="small"
                      label="Headers, one per line"
                      multiline
                      minRows={2}
                      defaultValue={headersText(def.headers)}
                      key={`headers-${selected}`}
                      onBlur={(e) => update({ headers: parseHeaders(e.target.value) })}
                      disabled={!editable}
                      helperText={
                        <>
                          <code>Authorization: Bearer {'{env:CRM_TOKEN}'}</code> — <code>{'{env:NAME}'}</code> is read from the engine's environment at call time, so secrets are never stored here.
                        </>
                      }
                      slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
                    />
                    <Divider />
                    <Typography variant="subtitle2">How to read the reply</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Press Try it to see the reply as it comes; the pickers below then offer the fields of the first item. The engine finds the list at the items path, or at the root when the reply is an array, or the first array inside the reply.
                    </Typography>
                    <Stack direction="row" spacing={1.5}>
                      <TextField size="small" label="Items path" value={def.itemsPath ?? ''} onChange={(e) => update({ itemsPath: e.target.value })} disabled={!editable} placeholder="data.items" helperText="Empty when the reply is the array" sx={{ flex: 1 }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
                      <FieldPicker label="Value field" value={def.valueField ?? ''} keys={preview?.keys ?? []} onChange={(valueField) => update({ valueField })} disabled={!editable} helper="Stored in the case" />
                      <FieldPicker label="Label field" value={def.labelField ?? ''} keys={preview?.keys ?? []} onChange={(labelField) => update({ labelField })} disabled={!editable} helper="What people see" />
                      <FieldPicker label="Parent field" value={def.parentField ?? ''} keys={preview?.keys ?? []} onChange={(parentField) => update({ parentField })} disabled={!editable} helper="Hierarchies only" />
                      <TextField size="small" label="Cache (s)" type="number" value={def.cacheSeconds ?? 300} onChange={(e) => update({ cacheSeconds: Math.max(0, Number(e.target.value) || 0) })} disabled={!editable} sx={{ width: 110 }} helperText="0 = never" />
                    </Stack>
                  </>
                )}
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2 }} data-testid="lookup-try">
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
                  <Typography variant="subtitle2">Try it</Typography>
                  {def.kind === 'rest' && (def.url?.includes('{q}') || !def.url) && <TextField size="small" label="Text typed ({q})" value={testQ} onChange={(e) => setTestQ(e.target.value)} sx={{ width: 200 }} />}
                  {def.kind === 'static' && <TextField size="small" label="Text typed" value={testQ} onChange={(e) => setTestQ(e.target.value)} sx={{ width: 200 }} />}
                  {parameters.map((p) => (
                    <TextField key={p} size="small" label={`{${p}}`} value={testParams[p] ?? ''} onChange={(e) => setTestParams((t) => ({ ...t, [p]: e.target.value }))} sx={{ width: 200 }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
                  ))}
                  <Button variant="outlined" startIcon={<PlayArrowIcon />} onClick={tryIt} disabled={trying || (def.kind === 'rest' && !def.url?.trim())} data-testid="try-lookup">
                    {trying ? 'Calling…' : 'Try it'}
                  </Button>
                </Stack>
                {preview && (
                  <>
                    {preview.error ? (
                      <Alert severity="error" sx={{ py: 0 }}>
                        {preview.error}
                        {preview.requestUrl && (
                          <Typography variant="caption" sx={{ display: 'block', fontFamily: 'monospace' }}>
                            {preview.requestUrl}
                          </Typography>
                        )}
                      </Alert>
                    ) : (
                      <Alert severity="success" sx={{ py: 0 }}>
                        {preview.count} {preview.count === 1 ? 'entry' : 'entries'}
                        {preview.requestUrl && (
                          <Typography variant="caption" sx={{ display: 'block', fontFamily: 'monospace' }}>
                            {preview.requestUrl}
                          </Typography>
                        )}
                      </Alert>
                    )}
                    <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">
                          As a control shows it (value → label)
                        </Typography>
                        <Table size="small" sx={{ '& td, & th': { py: 0.25, fontSize: 12.5 } }} data-testid="preview-entries">
                          <TableHead>
                            <TableRow>
                              <TableCell>Value</TableCell>
                              <TableCell>Label</TableCell>
                              {def.parentField && <TableCell>Parent</TableCell>}
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {preview.entries.slice(0, 12).map((e) => (
                              <TableRow key={e.value}>
                                <TableCell sx={{ fontFamily: 'monospace' }}>{e.value}</TableCell>
                                <TableCell>{e.label}</TableCell>
                                {def.parentField && <TableCell sx={{ fontFamily: 'monospace' }}>{e.parent ?? ''}</TableCell>}
                              </TableRow>
                            ))}
                            {preview.entries.length === 0 && (
                              <TableRow>
                                <TableCell colSpan={3} sx={{ color: 'text.secondary' }}>
                                  No entries{preview.keys.length ? ' — check the value and label fields' : ''}.
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                        {preview.keys.length > 0 && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                            Fields in each item: {preview.keys.map((k) => <Chip key={k} size="small" label={k} sx={{ mr: 0.5, fontFamily: 'monospace', fontSize: 11, height: 20 }} />)}
                            <br />
                            Every field travels with the entry: an autocomplete with "store the whole record" puts them all in the case variable.
                          </Typography>
                        )}
                      </Box>
                      {preview.raw !== null && (
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" sx={{ alignItems: 'center' }}>
                            <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
                              The reply as it came
                            </Typography>
                            <Button size="small" onClick={() => setShowRaw((s) => !s)}>
                              {showRaw ? 'Hide' : 'Show'}
                            </Button>
                          </Stack>
                          {showRaw && (
                            <Box component="pre" sx={{ m: 0, p: 1, bgcolor: 'grey.50', border: 1, borderColor: 'divider', borderRadius: 1, fontSize: 11.5, maxHeight: 360, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }} data-testid="preview-raw">
                              {pretty(preview.raw)}
                            </Box>
                          )}
                        </Box>
                      )}
                    </Stack>
                  </>
                )}
              </Stack>
            </Paper>
          </Stack>
        )}
      </Box>
    </Box>
  );
}

function FieldPicker({ label, value, keys, onChange, disabled, helper }: { label: string; value: string; keys: string[]; onChange: (v: string) => void; disabled: boolean; helper: string }) {
  const options = [...new Set([...keys, ...(value ? [value] : [])])];
  return keys.length ? (
    <TextField select size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} helperText={helper} sx={{ flex: 1 }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}>
      <MenuItem value="">
        <em>—</em>
      </MenuItem>
      {options.map((k) => (
        <MenuItem key={k} value={k} sx={{ fontFamily: 'monospace', fontSize: 13 }}>
          {k}
        </MenuItem>
      ))}
    </TextField>
  ) : (
    <TextField size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} helperText={helper} sx={{ flex: 1 }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} />
  );
}

function pretty(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
