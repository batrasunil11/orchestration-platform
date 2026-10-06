// A process's page: the dashboard template chosen in app.config.ts, with the open case in the URL.
import { Stack, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router';
import { ProcessDashboard } from '@orchestration/dashboard';
import { useAppConfig } from '../platform';

export function ProcessPage() {
  const { config } = useAppConfig();
  const { processKey = '', caseId } = useParams();
  const navigate = useNavigate();
  const page = config.processes.find((p) => p.key === processKey);
  if (!page) return <Typography color="text.secondary">This application does not show the process “{processKey}”.</Typography>;
  return (
    <Stack spacing={2}>
      <Typography variant="h6">{page.label}</Typography>
      <ProcessDashboard
        key={page.key}
        processKey={page.key}
        template={page.template}
        openCaseId={caseId ?? null}
        onOpenCase={(row) => navigate(`/processes/${page.key}/cases/${row.id}`)}
        onCloseCase={() => navigate(`/processes/${page.key}`)}
        onOpenTask={(task) => navigate(`/tasks/${task.id}`)}
        openTaskId={null}
      />
    </Stack>
  );
}
