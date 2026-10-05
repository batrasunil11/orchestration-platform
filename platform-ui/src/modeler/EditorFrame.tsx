import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Chip, Paper, Snackbar, Stack, Tooltip, Typography } from '@mui/material';
import { ApiError } from '@orchestration/client';
import { ROLE_LABELS, useProject, type PermissionName } from '../project/ProjectContext';

export interface Notice {
  ok: boolean;
  message: string;
  details?: string[];
}

interface EditorFrameProps {
  title: string;
  hint: string;
  /** Chips shown next to the title (draft, deployed version, unsaved changes) */
  status?: ReactNode;
  onDeploy: () => Promise<string>;
  /** Extra buttons shown next to Deploy */
  actions?: ReactNode;
  /** Content shown under the editor, such as test results */
  footer?: ReactNode;
  /** A message from an action other than Deploy (save, import, export) */
  notice?: Notice | null;
  /** Text of the main button; "Publish" for forms */
  deployLabel?: string;
  /** What changing this kind of model needs; a persona without it sees the editor read-only */
  permission: PermissionName;
  children: ReactNode;
}

// Shared chrome around the process, rules and form editors: title, actions, result message
export function EditorFrame({ title, hint, status, onDeploy, actions, footer, notice, deployLabel = 'Deploy', permission, children }: EditorFrameProps) {
  const { me, can } = useProject();
  const allowed = can(permission);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Notice | null>(null);

  useEffect(() => {
    if (notice) setResult(notice);
  }, [notice]);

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
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
            <Typography variant="h6" data-testid="editor-title">
              {title}
            </Typography>
            {status}
            {!allowed && <Chip size="small" label={`read-only · ${me.name} is ${ROLE_LABELS[me.role].toLowerCase()}`} variant="outlined" data-testid="read-only-chip" />}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {hint}
          </Typography>
        </Box>
        {actions}
        <Tooltip title={allowed ? '' : `${me.name}'s role (${ROLE_LABELS[me.role].toLowerCase()}) cannot ${deployLabel.toLowerCase()} this.`}>
          <span>
            <Button variant="contained" onClick={deploy} disabled={busy || !allowed}>
              {busy ? 'Working…' : deployLabel}
            </Button>
          </span>
        </Tooltip>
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
