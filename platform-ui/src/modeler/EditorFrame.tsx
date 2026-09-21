import { useState, type ReactNode } from 'react';
import { Alert, Box, Button, Paper, Snackbar, Stack, Typography } from '@mui/material';
import { ApiError } from '../api/models';

interface EditorFrameProps {
  title: string;
  hint: string;
  onDeploy: () => Promise<string>;
  /** Extra buttons shown next to Deploy */
  actions?: ReactNode;
  /** Content shown under the editor, such as test results */
  footer?: ReactNode;
  children: ReactNode;
}

// Shared chrome around the process and rules editors: title, actions, result message
export function EditorFrame({ title, hint, onDeploy, actions, footer, children }: EditorFrameProps) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; details?: string[] } | null>(null);

  const deploy = async () => {
    setBusy(true);
    try {
      const message = await onDeploy();
      setResult({ ok: true, message });
    } catch (e) {
      const details =
        e instanceof ApiError ? e.errors.map((err) => `Rule ${err.rule}, ${err.column}: ${err.reason}`) : undefined;
      setResult({ ok: false, message: e instanceof Error ? e.message : String(e), details });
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
        {actions}
        <Button variant="contained" onClick={deploy} disabled={busy}>
          {busy ? 'Deploying…' : 'Deploy'}
        </Button>
      </Stack>
      <Paper variant="outlined" sx={{ flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
        {children}
      </Paper>
      {footer}
      <Snackbar
        open={result !== null}
        autoHideDuration={result?.ok ? 6000 : null}
        onClose={() => setResult(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={result?.ok ? 'success' : 'error'} onClose={() => setResult(null)}>
          {result?.message}
          {result?.details?.map((line) => (
            <Box key={line} component="div" sx={{ mt: 0.5 }}>
              {line}
            </Box>
          ))}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
