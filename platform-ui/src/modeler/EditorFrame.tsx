import { useState, type ReactNode } from 'react';
import { Alert, Box, Button, Paper, Snackbar, Stack, Typography } from '@mui/material';

interface EditorFrameProps {
  title: string;
  hint: string;
  onDeploy: () => Promise<string>;
  children: ReactNode;
}

// Shared chrome around the process and rules editors: title, deploy action, result message
export function EditorFrame({ title, hint, onDeploy, children }: EditorFrameProps) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const deploy = async () => {
    setBusy(true);
    try {
      const id = await onDeploy();
      setResult({ ok: true, message: `Deployed. New runs use this version (deployment ${id}).` });
    } catch (e) {
      setResult({ ok: false, message: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5} sx={{ height: '100%' }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6">{title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {hint}
          </Typography>
        </Box>
        <Button variant="contained" onClick={deploy} disabled={busy}>
          {busy ? 'Deploying…' : 'Deploy'}
        </Button>
      </Stack>
      <Paper variant="outlined" sx={{ flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
        {children}
      </Paper>
      <Snackbar open={result !== null} autoHideDuration={6000} onClose={() => setResult(null)}>
        <Alert severity={result?.ok ? 'success' : 'error'} onClose={() => setResult(null)}>
          {result?.message}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
