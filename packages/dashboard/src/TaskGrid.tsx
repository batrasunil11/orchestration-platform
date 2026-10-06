// Open tasks in a grid: name, case, queue, who has it, priority, due, age; scoped to the viewer's own
// tasks, their queues or everyone's. A row click opens the task (the host shows the form).
import { useMemo, useState } from 'react';
import { Box, Chip, Stack, ToggleButton, ToggleButtonGroup, Typography, useTheme } from '@mui/material';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, ICellRendererParams, RowClickedEvent } from 'ag-grid-community';
import { groupLabel, type DirectoryUser, type EngineTask } from '@orchestration/client';
import type { CaseRow } from './caseModel';
import { gridTheme, relative, when } from './grid';
import { personName } from './snapshot';
import type { Viewer } from './viewer';

export type TaskScope = 'mine' | 'queues' | 'all';

export interface TaskRow {
  task: EngineTask;
  subject: string;
  processName: string;
  queues: string[];
  overdue: boolean;
  /** mine: assigned to the viewer; queue: in one of their queues and free; other: someone else's */
  relation: 'mine' | 'queue' | 'other';
}

export function taskRows(tasks: EngineTask[], taskGroups: Record<string, string[]>, rows: CaseRow[], viewer: Viewer, now = Date.now()): TaskRow[] {
  const byCase = new Map(rows.map((r) => [r.id, r]));
  return tasks.map((task) => {
    const c = byCase.get(task.processInstanceId);
    const queues = taskGroups[task.id] ?? [];
    const relation: TaskRow['relation'] = viewer.user && task.assignee === viewer.user ? 'mine' : !task.assignee && (viewer.groups.length === 0 || queues.some((q) => viewer.groups.includes(q))) ? 'queue' : 'other';
    return { task, subject: c?.subject ?? task.processInstanceId.slice(0, 8), processName: c?.processName ?? task.processDefinitionId.split(':')[0], queues, overdue: Boolean(task.dueDate && new Date(task.dueDate).getTime() < now), relation };
  });
}

export const scopeRows = (rows: TaskRow[], scope: TaskScope, viewer: Viewer): TaskRow[] => {
  if (scope === 'all') return rows;
  if (scope === 'mine') return rows.filter((r) => r.relation === 'mine');
  return rows.filter((r) => r.relation !== 'other' || (!viewer.user && viewer.groups.length === 0));
};

export interface TaskGridProps {
  tasks: EngineTask[] | null;
  taskGroups: Record<string, string[]>;
  rows: CaseRow[];
  viewer: Viewer;
  people?: DirectoryUser[];
  initialScope?: TaskScope;
  onOpen?: (task: EngineTask, row: TaskRow) => void;
  selectedId?: string | null;
  height?: number | string;
  title?: string;
  bare?: boolean;
}

const WhoCell = ({ data, context }: ICellRendererParams<TaskRow> & { context: { people: DirectoryUser[]; viewer: Viewer } }) => {
  if (!data) return null;
  const { task } = data;
  if (task.assignee) return <Chip size="small" variant="outlined" color={data.relation === 'mine' ? 'primary' : 'default'} label={data.relation === 'mine' ? 'yours' : `${personName(context.people, task.assignee)} is on it`} />;
  return <span style={{ opacity: 0.7 }}>{data.queues.map(groupLabel).join(', ') || 'no queue'}</span>;
};

export function TaskGrid({ tasks, taskGroups, rows, viewer, people = [], initialScope, onOpen, selectedId, height = 420, title = 'Tasks', bare }: TaskGridProps) {
  const theme = useTheme();
  const personal = Boolean(viewer.user);
  const [scope, setScope] = useState<TaskScope>(initialScope ?? (personal ? 'queues' : 'all'));
  const all = useMemo(() => (tasks ? taskRows(tasks, taskGroups, rows, viewer) : []), [tasks, taskGroups, rows, viewer]);
  const visible = useMemo(() => scopeRows(all, scope, viewer), [all, scope, viewer]);
  const counts = useMemo(() => ({ mine: all.filter((r) => r.relation === 'mine').length, queues: scopeRows(all, 'queues', viewer).length, all: all.length }), [all, viewer]);

  const columns = useMemo<ColDef<TaskRow>[]>(
    () => [
      { headerName: 'Task', valueGetter: (p) => p.data?.task.name, flex: 1.3, minWidth: 180, cellStyle: { fontWeight: 500 } },
      { headerName: 'Case', field: 'subject', flex: 1, minWidth: 150 },
      { headerName: 'Process', field: 'processName', flex: 0.9, minWidth: 140 },
      { headerName: 'Who', colId: 'who', valueGetter: (p) => (p.data?.task.assignee ? personName(people, p.data.task.assignee) : (p.data?.queues.map(groupLabel).join(', ') ?? '')), cellRenderer: WhoCell, flex: 1, minWidth: 160 },
      { headerName: 'Priority', valueGetter: (p) => p.data?.task.priority ?? 50, width: 95, type: 'rightAligned', cellRenderer: ({ value }: ICellRendererParams<TaskRow>) => (typeof value === 'number' && value >= 80 ? <Chip size="small" color="warning" label={`high (${value})`} /> : <span>{String(value ?? '')}</span>) },
      { headerName: 'Due', colId: 'due', valueGetter: (p) => p.data?.task.dueDate ?? '', valueFormatter: (p) => when(p.value as string), cellStyle: (p) => (p.data?.overdue ? { color: theme.palette.error.main, fontWeight: 600 } : null), width: 110 },
      { headerName: 'Created', colId: 'created', valueGetter: (p) => p.data?.task.createTime ?? '', valueFormatter: (p) => relative(p.value as string), width: 120, sort: 'desc' }
    ],
    [people, theme.palette.error.main]
  );

  return (
    <Stack spacing={1} data-testid="task-grid">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        {!bare && (
          <Typography variant="subtitle1" sx={{ mr: 'auto' }}>
            {title}
            {tasks && <Chip size="small" label={visible.length} sx={{ ml: 1 }} data-testid="task-count" />}
          </Typography>
        )}
        <ToggleButtonGroup size="small" exclusive value={scope} onChange={(_, v) => v && setScope(v as TaskScope)} data-testid="task-scope">
          {personal && <ToggleButton value="mine">My tasks ({counts.mine})</ToggleButton>}
          {personal && <ToggleButton value="queues">My queues ({counts.queues})</ToggleButton>}
          <ToggleButton value="all">Everyone ({counts.all})</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <Box sx={{ height, width: '100%', position: 'relative' }} data-testid="tasks-table">
        {tasks === null && (
          <Typography variant="body2" color="text.secondary" sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1, bgcolor: 'background.paper' }}>
            Loading…
          </Typography>
        )}
        <AgGridReact<TaskRow>
          theme={gridTheme(theme)}
          rowData={visible}
          columnDefs={columns}
          context={{ people, viewer }}
          getRowId={(p) => p.data.task.id}
          defaultColDef={{ sortable: true, resizable: true, filter: true }}
          onRowClicked={(e: RowClickedEvent<TaskRow>) => e.data && onOpen?.(e.data.task, e.data)}
          rowSelection={{ mode: 'singleRow', checkboxes: false, enableClickSelection: true }}
          rowClassRules={{ 'case-grid-selected': (p) => p.data?.task.id === selectedId }}
          overlayNoRowsTemplate={'<span style="padding:12px">Nothing waiting.</span>'}
          suppressCellFocus
          animateRows={false}
        />
      </Box>
    </Stack>
  );
}
