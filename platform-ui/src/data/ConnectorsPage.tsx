// Connectors defined without code: a process step that calls an HTTP API with case data and writes parts of
// the reply into case data. Defined here, tried against the real API with sample values, then picked on any
// Connector step in the process editor. Connectors provided in Java by developers are listed read-only.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Divider, List, ListItemButton, ListItemText, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { connectorReads, replyPaths, type ConnectorInfo, type ConnectorPreview, type HttpConnectorDefinition } from '@orchestration/client';
import { client } from '../client';
import { useCan } from '../project/ProjectContext';

const EMPTY: HttpConnectorDefinition = { name: '', label: '', description: '', method: 'GET', url: '', headers: {}, body: '', writes: {}, timeoutSeconds: 30, onError: 'fail' };

const headersText = (headers: Record<string, string> | undefined) => Object.entries(headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n');
const parseHeaders = (text: string) =>
  Object.fromEntries(
    text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes(':'))
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()])
  );
const writesText = (writes: Record<string, string> | undefined) => Object.entries(writes ?? {}).map(([k, v]) => `${k} = ${v}`).join('\n');
const parseWrites = (text: string) =>
  Object.fromEntries(
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf('=');
        return i < 0 ? [l, l] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
      })
      .filter(([k]) => k)
  );

interface Props {
  initialName?: string;
  /** In the process editor's dialog: offer to use the saved connector */
  onUse?: (name: string) => void;
  compact?: boolean;
}

export function ConnectorsPage({ initialName, onUse, compact }: Props) {
  const mayEdit = useCan()('EDIT_DATA');
  const [defs, setDefs] = useState<HttpConnectorDefinition[]>([]);
  const [javaConnectors, setJavaConnectors] = useState<ConnectorInfo[]>([]);
  const [selected, setSelected] = useState<string | null>(initialName ?? null);
  const [def, setDef] = useState<HttpConnectorDefinition | null>(null);
  const [dirty, setDirty] = useState(false);
  const [sample, setSample] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ConnectorPreview | null>(null);
  const [trying, setTrying] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async (select?: string | null) => {
    const [list, all] = await Promise.all([client.connectors.list().catch(() => []), client.connectors.catalog().catch(() => [])]);
    setDefs(list);
    setJavaConnectors(all.filter((c) => c.kind !== 'http'));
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
    client.connectors.get(selected)
      .then((d) => !cancelled && (setDef({ ...EMPTY, ...d, headers: d.headers ?? {}, writes: d.writes ?? {} }), setDirty(false)))
      .catch(() => !cancelled && setDef(null));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const reads = useMemo(() => (def ? connectorReads(def) : []), [def]);
  const editable = !def || def.source !== 'config';
  const update = (changes: Partial<HttpConnectorDefinition>) => {
    setDef((d) => (d ? { ...d, ...changes } : d));
    setDirty(true);
  };

  const tryIt = async () => {
    if (!def) return;
    setTrying(true);
    try {
      const values = Object.fromEntries(Object.entries(sample).filter(([, v]) => v !== '').map(([k, v]) => [k, /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v === 'true' ? true : v === 'false' ? false : v]));
      setPreview(await client.connectors.preview(def, values));
    } catch (e) {
      setPreview({ url: def.url, reply: null, writes: {}, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setTrying(false);
    }
  };

  const save = async () => {
    if (!def) return;
    try {
      const name = def.name.trim();
      await client.connectors.save({ ...def, name });
      setNotice({ ok: true, text: `"${def.label || name}" saved. Pick it on a Connector step in the process editor.` });
      setDirty(false);
      await refresh(name);
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const remove = async () => {
    if (!def || !selected || selected === '__new__') return;
    await client.connectors.delete(selected);
    await refresh(null);
  };

  const paths = preview?.reply !== undefined && preview?.reply !== null ? replyPaths(preview.reply) : [];

  return (
    <Box sx={{ display: 'flex', height: '100%', minHeight: compact ? 480 : undefined }} data-testid="connectors-page">
      <Box sx={{ width: 300, borderRight: 1, borderColor: 'divider', overflow: 'auto', flexShrink: 0 }}>
        <Stack direction="row" sx={{ p: 1.5, alignItems: 'center' }}>
          <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
            Connectors
          </Typography>
          <Button size="small" startIcon={<AddIcon />} onClick={() => setSelected('__new__')} disabled={!mayEdit} data-testid="new-connector">
            New
          </Button>
        </Stack>
        <Divider />
        <Typography variant="overline" sx={{ px: 1.5, pt: 1, display: 'block', color: 'text.secondary' }}>
          Defined here or in application.yml
        </Typography>
        <List dense disablePadding>
          {defs.map((c) => (
            <ListItemButton key={c.name} selected={selected === c.name} onClick={() => setSelected(c.name)} data-testid={`connector-${c.name}`}>
              <ListItemText primary={c.label} secondary={`${c.method} · ${c.source === 'config' ? 'application.yml' : 'defined here'}`} />
            </ListItemButton>
          ))}
          {!defs.length && (
            <Typography variant="caption" color="text.secondary" sx={{ px: 1.5 }}>
              None yet. Press New to define one from an API.
            </Typography>
          )}
        </List>
        <Typography variant="overline" sx={{ px: 1.5, pt: 1, display: 'block', color: 'text.secondary' }}>
          Provided in code (developers)
        </Typography>
        <List dense disablePadding>
          {javaConnectors.map((c) => (
            <ListItemButton key={c.name} disabled>
              <ListItemText primary={c.label} secondary={`reads ${c.reads.join(', ') || '—'} · writes ${c.writes.join(', ') || '—'}`} />
            </ListItemButton>
          ))}
        </List>
      </Box>
      <Box sx={{ flex: 1, overflow: 'auto', p: 2 }}>
        {!def && (
          <Typography variant="body2" color="text.secondary">
            A connector is a process step that calls an API. Pick one on the left or press New. In the URL, headers and body, <code>{'{field}'}</code> is filled from the case data; <code>{'{env:NAME}'}</code> reads a secret from the engine's environment; <code>{'{self}'}</code> is this engine (the mock systems). The reply is mapped field by field into case data, so the next steps, rules and forms can use it.
          </Typography>
        )}
        {def && (
          <Stack spacing={2} sx={{ maxWidth: 900 }}>
            {!editable && <Alert severity="info">Configured in application.yml: shown here, changed by a developer. Save as to make a copy you can edit.</Alert>}
            <Stack direction="row" spacing={2}>
              <TextField size="small" label="Name" value={def.name} onChange={(e) => update({ name: e.target.value.replace(/[^A-Za-z0-9_-]/g, '') })} disabled={selected !== '__new__'} helperText="Technical; letters, digits, _ and -" sx={{ width: 240 }} />
              <TextField size="small" label="Label" value={def.label} onChange={(e) => update({ label: e.target.value })} disabled={!editable} sx={{ flex: 1 }} />
            </Stack>
            <TextField size="small" label="Description" value={def.description ?? ''} onChange={(e) => update({ description: e.target.value })} disabled={!editable} />
            <Stack direction="row" spacing={2}>
              <TextField select size="small" label="Method" value={def.method} onChange={(e) => update({ method: e.target.value })} disabled={!editable} sx={{ width: 120 }}>
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                  <MenuItem key={m} value={m}>
                    {m}
                  </MenuItem>
                ))}
              </TextField>
              <TextField size="small" label="URL" value={def.url} onChange={(e) => update({ url: e.target.value })} disabled={!editable} sx={{ flex: 1 }} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} helperText="https://crm.example.com/clients/{clientId}  ·  {self}/mock/… for the mock systems" />
            </Stack>
            <TextField size="small" label="Headers, one per line" multiline minRows={2} value={headersText(def.headers)} onChange={(e) => update({ headers: parseHeaders(e.target.value) })} disabled={!editable} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} helperText="Authorization: Bearer {env:CRM_TOKEN}" />
            {def.method !== 'GET' && (
              <TextField size="small" label="Body (JSON)" multiline minRows={3} value={def.body ?? ''} onChange={(e) => update({ body: e.target.value })} disabled={!editable} slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }} helperText='{"legalName": "{legalName}", "amount": {requestedAmount}}  ·  a {field} inside quotes becomes text, standing alone it becomes the JSON value' />
            )}
            <Stack direction="row" spacing={2}>
              <TextField select size="small" label="When the call fails" value={def.onError} onChange={(e) => update({ onError: e.target.value as 'fail' | 'skip' })} disabled={!editable} sx={{ width: 320 }} helperText={def.onError === 'fail' ? 'The step raises an error a model can catch with an error event (a fallback path).' : 'Nothing is written and the case goes on.'}>
                <MenuItem value="fail">Stop with an error (the model can catch it)</MenuItem>
                <MenuItem value="skip">Carry on without writing anything</MenuItem>
              </TextField>
              <TextField size="small" label="Timeout (seconds)" type="number" value={def.timeoutSeconds ?? 30} onChange={(e) => update({ timeoutSeconds: Math.max(1, Number(e.target.value) || 30) })} disabled={!editable} sx={{ width: 160 }} />
            </Stack>

            <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="connector-try">
              <Typography variant="subtitle2" gutterBottom>
                Try it
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {reads.length ? 'Sample values for the case data the call needs:' : 'The call needs no case data.'}
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', my: 1 }}>
                {reads.map((p) => (
                  <TextField key={p} size="small" label={p} value={sample[p] ?? ''} onChange={(e) => setSample({ ...sample, [p]: e.target.value })} sx={{ width: 200 }} />
                ))}
                <Button variant="outlined" startIcon={<PlayArrowIcon />} onClick={tryIt} disabled={trying || !def.url} data-testid="try-connector">
                  {trying ? 'Calling…' : 'Try it'}
                </Button>
              </Stack>
              {preview?.error && <Alert severity="error">{preview.error}</Alert>}
              {preview && !preview.error && (
                <Stack spacing={1}>
                  <Alert severity="success">
                    Called {preview.url}. {paths.length} field{paths.length === 1 ? '' : 's'} in the reply.
                  </Alert>
                  <Box component="pre" sx={{ m: 0, p: 1, bgcolor: 'grey.50', border: 1, borderColor: 'divider', borderRadius: 1, fontSize: 12, maxHeight: 220, overflow: 'auto' }} data-testid="connector-reply">
                    {JSON.stringify(preview.reply, null, 2)}
                  </Box>
                  <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                    {paths.slice(0, 40).map((p) => (
                      <Chip
                        key={p}
                        size="small"
                        variant="outlined"
                        label={p}
                        onClick={() => {
                          const field = (p.split(/[.[\]]/).filter(Boolean).pop() ?? 'value').replace(/^\d+$/, 'value');
                          if (!def.writes[field]) update({ writes: { ...def.writes, [field]: p } });
                        }}
                      />
                    ))}
                  </Stack>
                </Stack>
              )}
            </Paper>

            <TextField
              size="small"
              label="Write into case data, one per line"
              multiline
              minRows={3}
              value={writesText(def.writes)}
              onChange={(e) => update({ writes: parseWrites(e.target.value) })}
              disabled={!editable}
              slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
              helperText="caseField = path.in.the.reply  ·  click a field of the reply above to add it  ·  [0].name reads the first item of a list  ·  '.' is the whole reply"
            />
            {preview && !preview.error && Object.keys(preview.writes).length > 0 && (
              <Table size="small" data-testid="connector-writes">
                <TableHead>
                  <TableRow>
                    <TableCell>Case data field</TableCell>
                    <TableCell>Value from the reply</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {Object.entries(preview.writes).map(([k, v]) => (
                    <TableRow key={k}>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: 12.5 }}>{k}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: 12.5 }}>{v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {notice && <Alert severity={notice.ok ? 'success' : 'error'}>{notice.text}</Alert>}
            <Stack direction="row" spacing={1}>
              {editable && (
                <Button variant="contained" onClick={save} disabled={!mayEdit || !def.name.trim() || !def.url.trim() || (!dirty && selected !== '__new__')} data-testid="save-connector">
                  Save
                </Button>
              )}
              {!editable && (
                <Button variant="outlined" onClick={() => (setSelected('__new__'), setTimeout(() => setDef({ ...def, name: `${def.name}Copy`, source: undefined }), 0))}>
                  Save as…
                </Button>
              )}
              {onUse && selected && selected !== '__new__' && !dirty && (
                <Button variant="outlined" onClick={() => onUse(selected)}>
                  Use this connector
                </Button>
              )}
              {editable && selected && selected !== '__new__' && (
                <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={remove} disabled={!mayEdit}>
                  Delete
                </Button>
              )}
            </Stack>
          </Stack>
        )}
      </Box>
    </Box>
  );
}
