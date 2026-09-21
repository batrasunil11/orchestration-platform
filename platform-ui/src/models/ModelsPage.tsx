import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from '@mui/material';
import { deployDecision, deployProcess, listModels, type ModelVersion } from '../api/models';
import { DEPLOY_ORDER, USE_CASES } from '../usecases/catalog';

// The model registry: every deployed version, plus a one-click deploy of the demo use cases
export function ModelsPage() {
  const [models, setModels] = useState<ModelVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      setModels(await listModels());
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
          model.type === 'DMN'
            ? (await deployDecision(model.fileName, model.xml)).model.version
            : (await deployProcess(model.fileName, model.xml)).version;
        setLog((l) => [...l, `${model.type} ${model.key}: deployed version ${version}`]);
      } catch (e) {
        setLog((l) => [...l, `${model.type} ${model.key}: FAILED - ${e instanceof Error ? e.message : String(e)}`]);
      }
    }
    setBusy(false);
    await refresh();
  };

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">Model registry</Typography>
          <Typography variant="body2" color="text.secondary">
            Every version ever deployed, with the author's original file. Deploying never changes running cases.
          </Typography>
        </Stack>
        <Button variant="contained" onClick={deployAll} disabled={busy}>
          {busy ? 'Deploying…' : 'Deploy all demo models'}
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {log.length > 0 && (
        <Alert severity={log.some((l) => l.includes('FAILED')) ? 'warning' : 'success'}>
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
                <Chip key={p.key} size="small" label={`process: ${p.name}`} />
              ))}
              {u.decisions.map((d) => (
                <Chip key={d.key} size="small" color="primary" variant="outlined" label={`rules: ${d.name}`} />
              ))}
              <Chip size="small" variant="outlined" label={`${u.forms.length} forms`} />
            </Stack>
          </Paper>
        ))}
      </Stack>

      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Type</TableCell>
              <TableCell>Key</TableCell>
              <TableCell>Name</TableCell>
              <TableCell align="right">Version</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Author</TableCell>
              <TableCell>Deployed</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {models.map((m) => (
              <TableRow key={m.id} hover>
                <TableCell>
                  <Chip size="small" label={m.type} color={m.type === 'DMN' ? 'primary' : 'default'} variant="outlined" />
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>{m.key}</TableCell>
                <TableCell>{m.name}</TableCell>
                <TableCell align="right">{m.version}</TableCell>
                <TableCell>{m.status}</TableCell>
                <TableCell>{m.author ?? '—'}</TableCell>
                <TableCell>{new Date(m.createdAt).toLocaleString()}</TableCell>
              </TableRow>
            ))}
            {models.length === 0 && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    Nothing deployed yet. Use "Deploy all demo models" to load the use cases.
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
