// A task's form, by task id: loads the task, its case data, its queues and the form its step names,
// lets the person pick the task up and completes it in the engine. What an inbox opens.
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { groupLabel, type DirectoryUser, type EngineTask, type FormDefinition } from '@orchestration/client';
import type { FormEventHandler } from './events';
import { FormView } from './FormView';
import { useForms, useTask } from './hooks';
import { useClient, usePlatform } from './provider';

export interface TaskFormProps {
  taskId: string;
  /** The task was completed; the values are what was submitted */
  onCompleted?: (result: { taskId: string; processInstanceId: string; values: Record<string, unknown> }) => void;
  onError?: (error: Error) => void;
  onEvent?: FormEventHandler;
  /** The task's name, queues, due date and who has it, above the form (default: shown) */
  showHeader?: boolean;
  /** Offer Pick up / Put back in the queue (default: when the client has a user) */
  claim?: boolean;
  submitLabel?: string;
  /** Bundled forms to fall back on when the step's form key was never published */
  fallbackForms?: FormDefinition[];
  /** Extra content in the header, right of the title (a close button, say) */
  headerActions?: ReactNode;
  /** The task was picked up or put back: a list behind the form may want to refresh */
  onTaskChanged?: (task: EngineTask) => void;
}

export const isOverdue = (task: Pick<EngineTask, 'dueDate'>) => task.dueDate !== null && task.dueDate !== undefined && new Date(task.dueDate) < new Date();

export function TaskForm({ taskId, onCompleted, onError, onEvent, showHeader = true, claim, submitLabel = 'Complete task', fallbackForms, headerActions, onTaskChanged }: TaskFormProps) {
  const client = useClient();
  const { onEvent: providerEvent } = usePlatform();
  const { task, variables, groups, error, refresh } = useTask(taskId);
  const { byKey } = useForms({ fallback: fallbackForms });
  const [people, setPeople] = useState<DirectoryUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const user = client.user;
  const canClaim = claim ?? Boolean(user);

  useEffect(() => {
    client.directory.load().then((d) => setPeople(d.users));
  }, [client]);
  const personName = (id: string | null) => (id ? (people.find((u) => u.id === id)?.name ?? id) : '');

  const fail = (e: unknown) => {
    const err = e instanceof Error ? e : new Error(String(e));
    setProblem(err.message);
    onError?.(err);
    const event = { type: 'error' as const, formKey: task?.formKey ?? '', taskId, processInstanceId: task?.processInstanceId, values: {}, payload: err };
    onEvent?.(event);
    providerEvent?.(event);
  };

  const pickUp = async () => {
    setProblem(null);
    try {
      await client.tasks.claim(taskId);
      await refresh();
      if (task) onTaskChanged?.(task);
    } catch (e) {
      fail(e);
    }
  };
  const putBack = async () => {
    setProblem(null);
    try {
      await client.tasks.unclaim(taskId);
      await refresh();
      if (task) onTaskChanged?.(task);
    } catch (e) {
      fail(e);
    }
  };

  const complete = async (values: Record<string, unknown>) => {
    if (!task) return;
    setBusy(true);
    setProblem(null);
    try {
      await client.tasks.complete(taskId, values);
      const result = { taskId, processInstanceId: task.processInstanceId, values };
      const event = { type: 'completed' as const, formKey: task.formKey ?? '', taskId, processInstanceId: task.processInstanceId, values };
      onEvent?.(event);
      providerEvent?.(event);
      onCompleted?.(result);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (task === undefined) return <CircularProgress size={24} sx={{ m: 2 }} />;
  if (task === null) return <Alert severity="info">This task is no longer open: someone else completed it, or the case moved on.</Alert>;

  const form: FormDefinition = byKey(task.formKey) ?? { key: task.formKey ?? 'generic', title: task.name, context: Object.keys(variables), schema: { type: 'object', properties: {} }, uiSchema: {} };
  const mine = Boolean(user) && task.assignee === user;

  return (
    <Stack spacing={2} data-testid="task-form">
      {showHeader && (
        <Stack direction="row" sx={{ alignItems: 'flex-start', gap: 1 }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h6">
              {task.name}
              {task.priority >= 80 && <Chip size="small" color="warning" label="high priority" sx={{ ml: 1 }} />}
              {isOverdue(task) && <Chip size="small" color="error" label="overdue" sx={{ ml: 1 }} />}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {groups.map(groupLabel).join(', ')}
              {task.assignee && ` · picked up by ${personName(task.assignee)}`}
              {task.dueDate && ` · due ${new Date(task.dueDate).toLocaleString()}`}
            </Typography>
          </Box>
          {canClaim && !task.assignee && (
            <Button size="small" variant="outlined" onClick={() => void pickUp()} data-testid="pick-up" sx={{ whiteSpace: 'nowrap' }}>
              Pick up
            </Button>
          )}
          {canClaim && mine && (
            <Button size="small" variant="text" onClick={() => void putBack()} data-testid="put-back" sx={{ whiteSpace: 'nowrap' }}>
              Put back in the queue
            </Button>
          )}
          {headerActions}
        </Stack>
      )}
      {task.assignee && user && task.assignee !== user && <Alert severity="info">{personName(task.assignee)} has picked this task up. You can still complete it, or ask them.</Alert>}
      {problem && <Alert severity="warning">{problem}</Alert>}
      <FormView form={form} caseData={variables} submitLabel={submitLabel} busy={busy} onSubmit={complete} onEvent={onEvent} taskId={taskId} processInstanceId={task.processInstanceId} />
    </Stack>
  );
}
