// The ready-made dashboards of a process. One snapshot feeds every block; a template picks and arranges
// the blocks. An application renders <ProcessDashboard processKey template /> and gets a working page.
import { useMemo, useState } from 'react';
import { Alert, Box, Drawer, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { TaskForm } from '@orchestration/forms';
import type { DashboardConfig, DashboardTemplate, EngineTask, FormDefinition } from '@orchestration/client';
import { BarsChart, SlaChart, StatTiles, ThroughputChart } from './blocks';
import { CaseDetailDrawer } from './CaseDetailDrawer';
import { CaseGrid } from './CaseGrid';
import type { CaseRow } from './caseModel';
import { TEMPLATES } from './config';
import { processOptions, useProcessSnapshot, type Snapshot } from './snapshot';
import { byField, byPerson, byQueue, byStatus, byStep, cycleTimes, slaByTask, statsOf, throughput } from './stats';
import { TaskGrid } from './TaskGrid';
import { useViewer, type Viewer } from './viewer';

export interface ProcessDashboardProps {
  /** The process; none means every process of the project (the grid then shows and filters by process) */
  processKey?: string;
  /** Which arrangement; default: the one in the process's settings, else operations */
  template?: DashboardTemplate;
  /** Settings to use instead of the published ones */
  config?: Partial<DashboardConfig> | null;
  /** Who is looking; default: the client's user looked up in the directory */
  viewer?: Viewer | null;
  /** Called when a case is opened (the drawer still opens unless `openCaseId` is controlled by the host) */
  onOpenCase?: (row: CaseRow) => void;
  /** Called when a task is opened (the task drawer still opens unless `openTaskId` is controlled) */
  onOpenTask?: (task: EngineTask) => void;
  /** The case shown in the drawer, when the host keeps it (in the URL, say); with onCloseCase */
  openCaseId?: string | null;
  onCloseCase?: () => void;
  openTaskId?: string | null;
  onCloseTask?: () => void;
  /** Bundled forms to fall back on for tasks whose form was never published */
  fallbackForms?: FormDefinition[];
  /** Refresh period in ms (default 15 s; 0 = never) */
  every?: number;
  /** For analytics: how many days back (default 14) */
  days?: number;
  /** A heading above the page (default: none; the host usually has one) */
  title?: string;
}

export function ProcessDashboard({ processKey, template, config: given, viewer: givenViewer, onOpenCase, onOpenTask, openCaseId, onCloseCase, openTaskId, onCloseTask, fallbackForms, every, days = 14, title }: ProcessDashboardProps) {
  const viewer = useViewer(givenViewer);
  const { snapshot, config, error, refresh } = useProcessSnapshot(processKey, { every, config: given });
  const chosen: DashboardTemplate = template ?? config.defaultTemplate ?? 'operations';
  const [ownCase, setOwnCase] = useState<string | null>(null);
  const [ownTask, setOwnTask] = useState<string | null>(null);
  const caseId = openCaseId !== undefined ? openCaseId : ownCase;
  const taskId = openTaskId !== undefined ? openTaskId : ownTask;
  const selected = snapshot?.rows.find((r) => r.id === caseId) ?? null;
  const open = (row: CaseRow) => {
    onOpenCase?.(row);
    if (openCaseId === undefined) setOwnCase(row.id);
  };
  const openTaskOf = (task: EngineTask) => {
    onOpenTask?.(task);
    if (openTaskId === undefined) setOwnTask(task.id);
  };
  const closeCase = () => (openCaseId !== undefined ? onCloseCase?.() : setOwnCase(null));
  const closeTask = () => (openTaskId !== undefined ? onCloseTask?.() : setOwnTask(null));
  const processes = useMemo(() => (processKey ? undefined : processOptions(snapshot)), [processKey, snapshot]);

  return (
    <Stack spacing={2} data-testid={`dashboard-${chosen}`}>
      {title && <Typography variant="h6">{title}</Typography>}
      {error && <Alert severity="error">{error}</Alert>}
      <Template template={chosen} snapshot={snapshot} config={config} viewer={viewer} days={days} processes={processes} onOpenCase={open} onOpenTask={openTaskOf} onRefresh={refresh} selectedCase={caseId} selectedTask={taskId} />
      <CaseDetailDrawer row={selected} viewer={viewer} people={snapshot?.people} fallbackForms={fallbackForms} onChanged={refresh} onClose={closeCase} />
      <Drawer anchor="right" open={taskId !== null && !selected} onClose={closeTask} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 640 }, p: 2 } } }}>
        {taskId && !selected && (
          <TaskForm
            taskId={taskId}
            fallbackForms={fallbackForms}
            onTaskChanged={() => void refresh()}
            onCompleted={() => {
              closeTask();
              void refresh();
            }}
          />
        )}
      </Drawer>
    </Stack>
  );
}

interface TemplateProps {
  template: DashboardTemplate;
  snapshot: Snapshot | null;
  config: DashboardConfig;
  viewer: Viewer;
  days: number;
  /** Set when the dashboard spans every process: the grid shows and filters by process */
  processes?: { key: string; name: string }[];
  onOpenCase: (row: CaseRow) => void;
  onOpenTask: (task: EngineTask) => void;
  onRefresh: () => void;
  selectedCase: string | null;
  selectedTask: string | null;
}

function Template({ template, snapshot, config, viewer, days, processes, onOpenCase, onOpenTask, onRefresh, selectedCase, selectedTask }: TemplateProps) {
  const rows = snapshot?.rows ?? null;
  const stats = useMemo(() => (snapshot ? statsOf(snapshot) : null), [snapshot]);
  const nameOf = (id: string) => snapshot?.people.find((u) => u.id === id)?.name ?? id;
  switch (template) {
    case 'work':
      return (
        <Stack spacing={2}>
          <TaskGrid tasks={snapshot?.tasks ?? null} taskGroups={snapshot?.taskGroups ?? {}} rows={rows ?? []} viewer={viewer} people={snapshot?.people} initialScope={viewer.user ? 'mine' : 'all'} onOpen={onOpenTask} selectedId={selectedTask} title="Tasks" />
          <CaseGrid rows={rows} config={config} viewer={viewer} people={snapshot?.people} processes={processes} initialStatus={viewer.user ? 'mine' : 'open'} onOpen={onOpenCase} onRefresh={onRefresh} selectedId={selectedCase} height={360} title="Cases I am involved in" />
        </Stack>
      );
    case 'cases':
      return <CaseGrid rows={rows} config={config} viewer={viewer} people={snapshot?.people} processes={processes} onOpen={onOpenCase} onRefresh={onRefresh} selectedId={selectedCase} height={640} />;
    case 'team':
      return (
        <Stack spacing={2}>
          {stats && <StatTiles stats={stats} />}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <BarsChart title="Tasks per person" bars={snapshot ? byPerson(snapshot, nameOf) : []} label="Tasks" hint="Picked-up tasks by who holds them; the rest waits in a queue" />
            <BarsChart title="Waiting by queue" bars={snapshot ? byQueue(snapshot) : []} label="Tasks" />
          </Stack>
          <TaskGrid tasks={snapshot?.tasks ?? null} taskGroups={snapshot?.taskGroups ?? {}} rows={rows ?? []} viewer={viewer} people={snapshot?.people} initialScope="all" onOpen={onOpenTask} selectedId={selectedTask} title="Every open task" height={460} />
        </Stack>
      );
    case 'analytics': {
      const outcomes = (config.charts ?? []).filter((c) => c.kind === 'outcome' && c.field);
      return (
        <Stack spacing={2}>
          {stats && <StatTiles stats={stats} />}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <ThroughputChart points={throughput(rows ?? [], days)} title={`Started and finished per day, last ${days} days`} />
            <BarsChart title="Cycle time of finished cases" bars={cycleTimes(rows ?? [])} hint="From start to end" />
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <BarsChart title="Open cases by status" bars={byStatus(rows ?? [])} />
            <SlaChart rows={slaByTask(snapshot?.finishedTasks ?? [])} />
          </Stack>
          {outcomes.length > 0 && (
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              {outcomes.map((c) => (
                <BarsChart key={c.field} title={c.label ?? `Cases by ${c.field}`} bars={byField(rows ?? [], c.field as string)} />
              ))}
            </Stack>
          )}
        </Stack>
      );
    }
    default:
      return (
        <Stack spacing={2}>
          {stats && <StatTiles stats={stats} />}
          <CaseGrid rows={rows} config={config} viewer={viewer} people={snapshot?.people} processes={processes} onOpen={onOpenCase} onRefresh={onRefresh} selectedId={selectedCase} height={420} />
          <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2}>
            <Box sx={{ flex: 1.4, minWidth: 0 }}>
              <TaskGrid tasks={snapshot?.tasks ?? null} taskGroups={snapshot?.taskGroups ?? {}} rows={rows ?? []} viewer={viewer} people={snapshot?.people} initialScope="all" onOpen={onOpenTask} selectedId={selectedTask} title="Open tasks" height={320} />
            </Box>
            <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
              <BarsChart title="Waiting by queue" bars={snapshot ? byQueue(snapshot) : []} label="Tasks" />
              <BarsChart title="Open cases by step" bars={byStep(rows ?? [])} />
            </Stack>
          </Stack>
        </Stack>
      );
  }
}

/** A drop-down of the templates, for a host that lets the person switch */
export function TemplatePicker({ value, onChange }: { value: DashboardTemplate; onChange: (t: DashboardTemplate) => void }) {
  return (
    <TextField select size="small" label="View" value={value} onChange={(e) => onChange(e.target.value as DashboardTemplate)} sx={{ minWidth: 180 }} slotProps={{ htmlInput: { 'data-testid': 'template-picker' } }}>
      {TEMPLATES.map((t) => (
        <MenuItem key={t.value} value={t.value}>
          {t.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
