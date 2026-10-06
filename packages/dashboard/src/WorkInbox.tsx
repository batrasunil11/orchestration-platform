// The inbox: the viewer's tasks across every process (or the given ones), newest first, with the task's
// form in a drawer. What the platform's Inbox tab is, and what an application's "My work" page can be.
import { useMemo, useState } from 'react';
import { Alert, Box, Chip, Drawer, IconButton, Stack, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { groupLabel, type EngineTask, type FormDefinition } from '@orchestration/client';
import { TaskForm } from '@orchestration/forms';
import { columnsOf, opensAsPage, useForms } from '@orchestration/forms';
import { useProcessSnapshot } from './snapshot';
import './cases.css';
import { TaskGrid, taskRows, type TaskScope } from './TaskGrid';
import { useViewer, type Viewer } from './viewer';

export interface WorkInboxProps {
  /** Only these processes (default: every process of the project) */
  processKeys?: string[];
  viewer?: Viewer | null;
  fallbackForms?: FormDefinition[];
  /** Called when a task is opened (the drawer still opens unless `openTaskId` is controlled by the host) */
  onOpenTask?: (task: EngineTask) => void;
  /** The task shown in the drawer, when the host keeps it (in the URL, say); with onCloseTask */
  openTaskId?: string | null;
  onCloseTask?: () => void;
  /** The host shows the task itself: no drawer here */
  hideDrawer?: boolean;
  initialScope?: TaskScope;
  every?: number;
  title?: string;
}

export function WorkInbox({ processKeys, viewer: givenViewer, fallbackForms, onOpenTask, openTaskId, onCloseTask, hideDrawer, initialScope, every = 10000, title }: WorkInboxProps) {
  const viewer = useViewer(givenViewer);
  const { snapshot, error, refresh } = useProcessSnapshot(undefined, { every, history: false });
  const { byKey } = useForms({ fallback: fallbackForms });
  const [ownOpen, setOwnOpen] = useState<string | null>(null);
  const openId = openTaskId !== undefined ? openTaskId : ownOpen;
  const tasks = useMemo(() => (snapshot ? snapshot.tasks.filter((t) => !processKeys || processKeys.includes(t.processDefinitionId.split(':')[0])) : null), [snapshot, processKeys]);
  const rows = useMemo(() => (snapshot && tasks ? taskRows(tasks, snapshot.taskGroups, snapshot.rows, viewer) : []), [snapshot, tasks, viewer]);
  const mine = rows.filter((r) => r.relation !== 'other').length;
  const overdue = rows.filter((r) => r.overdue && r.relation !== 'other').length;
  const openTask = tasks?.find((t) => t.id === openId) ?? null;
  const form = openTask ? byKey(openTask.formKey) : undefined;
  const controlled = openTaskId !== undefined;
  const close = () => (controlled ? onCloseTask?.() : setOwnOpen(null));
  const open = (task: EngineTask) => {
    onOpenTask?.(task);
    if (!controlled) setOwnOpen(task.id);
  };
  const heading = title ?? (viewer.user ? `${viewer.name?.split(' ')[0] ?? 'My'}${viewer.name ? "'s" : ''} inbox` : 'Every open task');

  return (
    <Stack spacing={2} data-testid="work-inbox">
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6">
            {heading}
            <Chip size="small" label={viewer.user ? mine : rows.length} sx={{ ml: 1 }} data-testid="inbox-count" />
            {overdue > 0 && <Chip size="small" color="error" label={`${overdue} overdue`} sx={{ ml: 1 }} />}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {viewer.groups.length ? `Queues: ${viewer.groups.map(groupLabel).join(', ')}` : viewer.user ? 'No queues: only tasks assigned to you' : 'Every open task in the project'}
          </Typography>
        </Box>
        <IconButton onClick={() => void refresh()} aria-label="refresh">
          <RefreshIcon />
        </IconButton>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      <TaskGrid tasks={tasks} taskGroups={snapshot?.taskGroups ?? {}} rows={snapshot?.rows ?? []} viewer={viewer} people={snapshot?.people} initialScope={initialScope} onOpen={open} selectedId={openId} height="calc(100vh - 260px)" bare />
      {!hideDrawer && (
        <Drawer
          anchor="right"
          open={openTask !== null}
          onClose={close}
          // Wide enough for the form's columns: a multi-column form gets a page-like drawer, a form designed
          // for a desktop screen ("opens as a full page") takes the whole width
          slotProps={{ paper: { sx: { width: { xs: '100%', sm: form && opensAsPage(form.uiSchema) ? '100%' : form && columnsOf(form.uiSchema) >= 2 ? Math.min(1100, 520 + 300 * (columnsOf(form.uiSchema) - 1)) : 560 }, maxWidth: form && opensAsPage(form.uiSchema) ? 1600 : undefined, p: 2 } } }}
        >
          {openTask && (
            <TaskForm
              taskId={openTask.id}
              fallbackForms={fallbackForms}
              headerActions={
                <IconButton onClick={close} aria-label="close">
                  <span aria-hidden>✕</span>
                </IconButton>
              }
              onCompleted={() => {
                close();
                void refresh();
              }}
              onTaskChanged={() => void refresh()}
              onEvent={(e) => {
                if (e.type === 'error') void refresh();
              }}
            />
          )}
        </Drawer>
      )}
    </Stack>
  );
}
