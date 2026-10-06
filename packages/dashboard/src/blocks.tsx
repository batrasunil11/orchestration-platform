// The small blocks templates are made of: stat tiles and charts over a snapshot. Each takes the data it
// shows, so an application can compose its own page from them.
import type { ReactNode } from 'react';
import { Paper, Stack, Typography, useTheme } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { LineChart } from '@mui/x-charts/LineChart';
import { formatDuration } from './grid';
import type { Bar, DayPoint, Stats } from './stats';

export function StatTile({ label, value, hint, testId }: { label: string; value: string | number; hint?: string; testId?: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 150 }} data-testid={testId}>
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

/** The five numbers an operations view opens with */
export function StatTiles({ stats }: { stats: Stats }) {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="stat-tiles">
      <StatTile label="Open cases" value={stats.open} hint={`${stats.waitingOnPeople} waiting on a person`} testId="stat-open" />
      <StatTile label="Tasks waiting" value={stats.tasks} hint="across all queues" testId="stat-tasks" />
      <StatTile label="Overdue" value={stats.overdueTasks} hint="past due date, still open" testId="stat-overdue" />
      <StatTile label="Completed cases" value={stats.completed} hint={stats.avgCycleMs ? `avg cycle ${formatDuration(stats.avgCycleMs)}` : stats.cancelled ? `${stats.cancelled} cancelled` : undefined} testId="stat-completed" />
      <StatTile label="Tasks within SLA" value={stats.slaRate === null ? '—' : `${stats.slaRate}%`} hint={`${stats.finishedTasks} completed tasks`} testId="stat-sla" />
    </Stack>
  );
}

export function ChartCard({ title, children, empty, hint }: { title: string; children: ReactNode; empty?: boolean; hint?: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 280 }}>
      <Typography variant="subtitle1">{title}</Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" component="div">
          {hint}
        </Typography>
      )}
      {empty ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Nothing to show yet.
        </Typography>
      ) : (
        children
      )}
    </Paper>
  );
}

/** Horizontal bars: one per label */
export function BarsChart({ title, bars, label = 'Cases', hint, color }: { title: string; bars: Bar[]; label?: string; hint?: string; color?: string }) {
  const theme = useTheme();
  const shown = bars.slice(0, 12);
  return (
    <ChartCard title={title} empty={shown.length === 0} hint={hint}>
      <BarChart
        height={Math.max(160, 36 * shown.length + 60)}
        layout="horizontal"
        yAxis={[{ scaleType: 'band', data: shown.map((b) => b.label), width: 170 }]}
        xAxis={[{ tickMinStep: 1 }]}
        series={[{ data: shown.map((b) => b.value), color: color ?? theme.palette.primary.main, label }]}
        hideLegend
        grid={{ vertical: true }}
        sx={{ '& .MuiBarElement-root': { rx: 4 } }}
      />
    </ChartCard>
  );
}

/** Cases started and finished per day */
export function ThroughputChart({ points, title = 'Started and finished per day' }: { points: DayPoint[]; title?: string }) {
  const theme = useTheme();
  const any = points.some((p) => p.started || p.finished);
  return (
    <ChartCard title={title} empty={!any}>
      <LineChart
        height={240}
        xAxis={[{ scaleType: 'point', data: points.map((p) => p.day.slice(5)) }]}
        yAxis={[{ tickMinStep: 1 }]}
        series={[
          { data: points.map((p) => p.started), label: 'Started', color: theme.palette.primary.main, curve: 'linear' },
          { data: points.map((p) => p.finished), label: 'Finished', color: theme.palette.success.main, curve: 'linear' }
        ]}
        grid={{ horizontal: true }}
      />
    </ChartCard>
  );
}

/** Finished tasks on time and late, stacked per task */
export function SlaChart({ rows, title = 'Tasks on time and late' }: { rows: { label: string; onTime: number; late: number }[]; title?: string }) {
  const theme = useTheme();
  const shown = rows.slice(0, 10);
  return (
    <ChartCard title={title} empty={shown.length === 0} hint="Finished tasks that had a due date">
      <BarChart
        height={Math.max(160, 36 * shown.length + 60)}
        layout="horizontal"
        yAxis={[{ scaleType: 'band', data: shown.map((r) => r.label), width: 190 }]}
        xAxis={[{ tickMinStep: 1 }]}
        series={[
          { data: shown.map((r) => r.onTime), label: 'On time', color: theme.palette.success.main, stack: 'sla' },
          { data: shown.map((r) => r.late), label: 'Late', color: theme.palette.error.main, stack: 'sla' }
        ]}
        grid={{ vertical: true }}
      />
    </ChartCard>
  );
}
