// Start a request: one tab per configured process that has a start form; the platform's form starts the case.
import { Alert, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router';
import { StartForm, useStartForms } from '@orchestration/forms';
import { useAppConfig } from '../platform';

export function StartPage() {
  const { config } = useAppConfig();
  const { processKey } = useParams();
  const navigate = useNavigate();
  const { startForms } = useStartForms();
  const startable = config.processes.filter((p) => startForms.some((s) => s.processKey === p.key));
  const current = startable.find((p) => p.key === processKey) ?? startable[0];
  if (!current) return <Typography color="text.secondary">{startForms.length ? 'None of the configured processes has a start form.' : 'Loading…'}</Typography>;
  return (
    <Stack spacing={2} sx={{ maxWidth: 1100 }}>
      <Typography variant="h6">Start a request</Typography>
      <Tabs value={current.key} onChange={(_, k) => navigate(`/start/${k}`)} variant="scrollable">
        {startable.map((p) => (
          <Tab key={p.key} value={p.key} label={p.label} />
        ))}
      </Tabs>
      <Paper variant="outlined" sx={{ p: 3 }}>
        <StartForm key={current.key} processKey={current.key} onStarted={({ processInstanceId }) => navigate(`/processes/${current.key}/cases/${processInstanceId}`)} onError={(e) => console.error(e)} />
      </Paper>
      <Alert severity="info" variant="outlined">
        The form is the one designed in the platform for this process; its fields become the case&apos;s data.
      </Alert>
    </Stack>
  );
}
