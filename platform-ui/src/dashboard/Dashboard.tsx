import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Paper, Stack, Typography, useTheme } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import {
  listFinishedProcesses,
  listFinishedTasks,
  listProcessInstances,
  listTasks,
  type EngineTask,
  type HistoricProcessInstance,
  type HistoricTask,
  type ProcessInstance
} from '../api/engine';
import { groupLabel, type Persona } from '../personas';
import { CaseMonitor } from '../cases/CaseMonitor';

interface Snapshot {
  tasks: EngineTask[];
  running: ProcessInstance[];
  finished: HistoricProcessInstance[];
  finishedTasks: HistoricTask[];
  queueCounts: Record<string, number>;
}

const definitionKey = (definitionId: string) => definitionId.split(':')[0];

function formatDuration(ms: number): string {
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)} min`;
  return `${(ms / 3600000).toFixed(1)} h`;
}

function StatTile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 150 }}>
      <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.5 }}>
        {label}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 500 }}>
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      )}
    </Paper>
  );
}

// Live operational view built from the engine's runtime and history APIs
export function Dashboard({ persona }: { persona: Persona }) {
  const theme = useTheme();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [tasks, running, finished, finishedTasks] = await Promise.all([
        listTasks([]),
        listProcessInstances(),
        listFinishedProcesses(),
        listFinishedTasks()
      ]);
      // Queue sizes come from each task's candidate groups; fetch them in one pass
      const links = await Promise.all(
        tasks.map((t) =>
          fetch(`/process-api/runtime/tasks/${t.id}/identitylinks`)
            .then((r) => r.json() as Promise<{ type: string; group: string | null }[]>)
            .catch(() => [])
        )
      );
      const queueCounts: Record<string, number> = {};
      links.flat().forEach((l) => {
        if (l.type === 'candidate' && l.group) {
          queueCounts[l.group] = (queueCounts[l.group] ?? 0) + 1;
        }
      });
      setSnapshot({ tasks, running, finished, finishedTasks, queueCounts });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!snapshot) return <Typography color="text.secondary">Loading…</Typography>;

  const now = Date.now();
  const overdue = snapshot.tasks.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now).length;
  const parents = snapshot.running.filter((p) => !p.processDefinitionId.startsWith('kycReview'));
  const finishedParents = snapshot.finished.filter((p) => !p.processDefinitionId.startsWith('kycReview'));
  const durations = finishedParents.map((p) => p.durationInMillis ?? 0).filter((d) => d > 0);
  const avgCycle = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const finishedLateTasks = snapshot.finishedTasks.filter(
    (t) => t.dueDate && t.endTime && new Date(t.endTime) > new Date(t.dueDate)
  ).length;
  const slaRate = snapshot.finishedTasks.length
    ? Math.round(((snapshot.finishedTasks.length - finishedLateTasks) / snapshot.finishedTasks.length) * 100)
    : null;

  const queues = Object.entries(snapshot.queueCounts).sort((a, b) => b[1] - a[1]);
  const byProcess = Object.entries(
    [...snapshot.running, ...snapshot.finished].reduce<Record<string, { open: number; done: number }>>((acc, p) => {
      const key = p.processDefinitionName ?? definitionKey(p.processDefinitionId);
      acc[key] = acc[key] ?? { open: 0, done: 0 };
      if ('ended' in p) acc[key].open += 1;
      else acc[key].done += 1;
      return acc;
    }, {})
  );

  const bar = theme.palette.primary.main;
  const chartSx = { '& .MuiBarElement-root': { rx: 4 } };

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6">Operations</Typography>
        <Typography variant="body2" color="text.secondary">
          Live from the engine; refreshes every 15 seconds.
        </Typography>
      </Box>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <StatTile label="Open cases" value={parents.length} hint="running process instances" />
        <StatTile label="Tasks waiting" value={snapshot.tasks.length} hint="across all queues" />
        <StatTile label="Overdue" value={overdue} hint="past due date, still open" />
        <StatTile label="Completed cases" value={finishedParents.length} hint={avgCycle ? `avg cycle ${formatDuration(avgCycle)}` : undefined} />
        <StatTile label="Tasks within SLA" value={slaRate === null ? '—' : `${slaRate}%`} hint={`${snapshot.finishedTasks.length} completed tasks`} />
      </Stack>

      <CaseMonitor persona={persona} />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <Paper variant="outlined" sx={{ p: 2, flex: 1 }}>
          <Typography variant="subtitle1">Waiting by queue</Typography>
          {queues.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No open tasks.
            </Typography>
          ) : (
            <BarChart
              height={Math.max(180, 40 * queues.length + 60)}
              layout="horizontal"
              yAxis={[{ scaleType: 'band', data: queues.map(([g]) => groupLabel(g)), width: 170 }]}
              xAxis={[{ tickMinStep: 1 }]}
              series={[{ data: queues.map(([, n]) => n), color: bar, label: 'Tasks' }]}
              hideLegend
              grid={{ vertical: true }}
              sx={chartSx}
            />
          )}
        </Paper>
        <Paper variant="outlined" sx={{ p: 2, flex: 1 }}>
          <Typography variant="subtitle1">Cases by process</Typography>
          {byProcess.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No cases yet.
            </Typography>
          ) : (
            <BarChart
              height={Math.max(180, 40 * byProcess.length + 60)}
              layout="horizontal"
              yAxis={[{ scaleType: 'band', data: byProcess.map(([k]) => k), width: 170 }]}
              xAxis={[{ tickMinStep: 1 }]}
              series={[
                { data: byProcess.map(([, v]) => v.open), label: 'Open', color: bar, stack: 'cases' },
                { data: byProcess.map(([, v]) => v.done), label: 'Completed', color: theme.palette.grey[400], stack: 'cases' }
              ]}
              grid={{ vertical: true }}
              sx={chartSx}
            />
          )}
        </Paper>
      </Stack>
    </Stack>
  );
}
