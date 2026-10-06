// The Dashboard tab: the dashboard library's templates for one process (or every process of the project),
// with the process, the view and the open case in the URL, and a way to the process's dashboard settings.
import { useEffect, useMemo, useState } from 'react';
import { Button, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { DashboardTemplate, ProcessDefinition } from '@orchestration/client';
import { ProcessDashboard, TEMPLATES, TemplatePicker } from '@orchestration/dashboard';
import { client } from '../client';
import { ALL_FORMS } from '../usecases/catalog';
import { demoOnly } from '../project/bundled';
import { useProject, useProjectPath } from '../project/ProjectContext';
import { viewerOf } from '../tasks/InboxPage';

const isTemplate = (v: string | null): v is DashboardTemplate => TEMPLATES.some((t) => t.value === v);

export function DashboardPage() {
  const { persona, can } = useProject();
  const { processKey, caseId } = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  const [definitions, setDefinitions] = useState<ProcessDefinition[]>([]);
  useEffect(() => {
    client.cases
      .definitions()
      .then(setDefinitions)
      .catch(() => setDefinitions([]));
  }, []);
  const viewer = useMemo(() => viewerOf(persona), [persona]);
  const view = search.get('view');
  const template: DashboardTemplate | undefined = isTemplate(view) ? view : undefined;
  const base = processKey ? `dashboard/${encodeURIComponent(processKey)}` : 'dashboard';
  const query = view ? `?view=${view}` : '';
  const definition = definitions.find((d) => d.key === processKey);

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">{processKey ? (definition?.name ?? processKey) : 'Operations'}</Typography>
          <Typography variant="body2" color="text.secondary">
            {processKey ? 'Live from the engine; refreshes every 15 seconds. The statuses, columns and filters come from the dashboard settings of the process.' : 'Every case of the project; pick a process for its own dashboard, statuses and settings.'}
          </Typography>
        </Stack>
        <TextField select size="small" label="Process" value={processKey ?? ''} onChange={(e) => navigate(path(e.target.value ? `dashboard/${encodeURIComponent(e.target.value)}${query}` : `dashboard${query}`))} sx={{ minWidth: 240 }} slotProps={{ htmlInput: { 'data-testid': 'dashboard-process' } }}>
          <MenuItem value="">All processes</MenuItem>
          {definitions.map((d) => (
            <MenuItem key={d.key} value={d.key}>
              {d.name ?? d.key}
            </MenuItem>
          ))}
        </TextField>
        <TemplatePicker
          value={template ?? 'operations'}
          onChange={(t) => {
            const next = new URLSearchParams(search);
            next.set('view', t);
            setSearch(next, { replace: true });
          }}
        />
        {processKey && (
          <Tooltip title={can('EDIT_DASHBOARDS') ? 'Statuses in business words, the columns and filters, the default view' : 'Dashboard settings are edited by authors'}>
            <span>
              <Button variant="outlined" startIcon={<SettingsOutlinedIcon />} onClick={() => navigate(path(`dashboard/${encodeURIComponent(processKey)}/settings`))} disabled={!can('EDIT_DASHBOARDS')} data-testid="dashboard-settings">
                Settings
              </Button>
            </span>
          </Tooltip>
        )}
      </Stack>
      <ProcessDashboard
        key={processKey ?? '*'}
        processKey={processKey}
        template={template ?? 'operations'}
        viewer={viewer}
        fallbackForms={demoOnly(ALL_FORMS)}
        openCaseId={caseId ?? null}
        onOpenCase={(row) => navigate(path(`${base}/cases/${row.id}${query}`))}
        onCloseCase={() => navigate(path(`${base}${query}`))}
      />
    </Stack>
  );
}
