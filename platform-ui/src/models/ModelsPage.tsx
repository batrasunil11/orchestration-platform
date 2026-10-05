import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import { loadForms } from '../forms/formsStore';
import { DEPLOY_ORDER, USE_CASES } from '../usecases/catalog';
import { type ModelVersion } from '@orchestration/client';
import { client } from '../client';

interface ModelsPageProps {
  /** Opens a model in its editor (Process or Rules tab) */
  onOpen: (type: ModelVersion['type'], key: string) => void;
}

// The model registry: every version and draft, uploads, plus a one-click deploy of the demo use cases
export function ModelsPage({ onOpen }: ModelsPageProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [models, setModels] = useState<ModelVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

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
  }, [refresh]);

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

  const drafts = models.filter((m) => m.status === 'DRAFT').length;

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">Model registry</Typography>
          <Typography variant="body2" color="text.secondary">
            Every version ever deployed, with the author's original file, and the drafts in progress. Deploying never changes running cases.
          </Typography>
        </Stack>
        <Button variant="outlined" onClick={() => fileInput.current?.click()} disabled={busy}>
          Upload BPMN / DMN / form files
        </Button>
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
        <Button variant="contained" onClick={deployAll} disabled={busy}>
          {busy ? 'Working…' : 'Deploy all demo models'}
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {log.length > 0 && (
        <Alert severity={log.some((l) => l.includes('FAILED')) ? 'warning' : 'success'} onClose={() => setLog([])}>
          {log.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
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

      <Paper variant="outlined">
        <Table size="small" data-testid="registry-table">
          <TableHead>
            <TableRow>
              <TableCell>Type</TableCell>
              <TableCell>Key</TableCell>
              <TableCell>Name</TableCell>
              <TableCell align="right">Version</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Author</TableCell>
              <TableCell>Saved</TableCell>
              <TableCell align="right">
                {drafts > 0 && <Chip size="small" color="warning" label={`${drafts} draft${drafts > 1 ? 's' : ''}`} />}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {models.map((m) => (
              <TableRow key={m.id} hover sx={m.status === 'DRAFT' ? { bgcolor: 'rgba(255, 210, 0, 0.08)' } : undefined}>
                <TableCell>
                  <Chip size="small" label={m.type} color={m.type === 'DMN' ? 'primary' : m.type === 'FORM' ? 'secondary' : 'default'} variant="outlined" />
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>{m.key}</TableCell>
                <TableCell>{m.name}</TableCell>
                <TableCell align="right">{m.status === 'DRAFT' ? '—' : m.version}</TableCell>
                <TableCell>
                  <Chip size="small" label={m.status === 'DRAFT' ? 'Draft' : 'Deployed'} color={m.status === 'DRAFT' ? 'warning' : 'success'} variant={m.status === 'DRAFT' ? 'filled' : 'outlined'} />
                </TableCell>
                <TableCell>{m.author ?? '—'}</TableCell>
                <TableCell>{new Date(m.createdAt).toLocaleString()}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title="Open in the editor">
                    <IconButton size="small" aria-label={`open ${m.key}`} onClick={() => onOpen(m.type, m.key)}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Download the file">
                    <IconButton size="small" aria-label={`download ${m.key} ${m.version}`} component="a" href={client.models.sourceUrl(m.id)} download={m.fileName}>
                      <DownloadIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {models.length === 0 && (
              <TableRow>
                <TableCell colSpan={8}>
                  <Typography variant="body2" color="text.secondary">
                    Nothing deployed yet. Use "Deploy all demo models" to load the use cases, or upload your own files.
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>
    </Stack>
  );
}
