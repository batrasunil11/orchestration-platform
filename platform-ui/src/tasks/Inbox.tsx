import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Box,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  Typography
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import CloseIcon from '@mui/icons-material/Close';
import { groupLabel, type Persona } from '../personas';
import { useForms } from '../forms/formsStore';
import { columnsOf, opensAsPage } from '@orchestration/forms';
import { type DirectoryUser, type EngineTask } from '@orchestration/client';
import { client } from '../client';
import { loadDirectory } from '../directory';
import { FormView } from '@orchestration/forms';

interface InboxProps {
  persona: Persona;
}

const isOverdue = (task: EngineTask) => task.dueDate !== null && new Date(task.dueDate) < new Date();

function relative(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (Math.abs(minutes) < 1) return 'just now';
  if (Math.abs(minutes) < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

export function Inbox({ persona }: InboxProps) {
  const [tasks, setTasks] = useState<EngineTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<EngineTask | null>(null);
  const [context, setContext] = useState<Record<string, unknown>>({});
  const [groups, setGroups] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<DirectoryUser[]>([]);
  const [claimError, setClaimError] = useState<string | null>(null);
  useEffect(() => {
    loadDirectory().then((d) => setPeople(d.users));
  }, []);
  const personName = (id: string | null) => (id ? (people.find((u) => u.id === id)?.name ?? id) : '');
  const mine = persona.groups.length > 0;

  const pickUp = async (task: EngineTask) => {
    setClaimError(null);
    try {
      await client.tasks.claim(task.id);
      await refresh();
      setSelected((t) => (t && t.id === task.id ? { ...t, assignee: persona.id } : t));
    } catch (e) {
      setClaimError(e instanceof Error ? e.message : String(e));
    }
  };
  const putBack = async (task: EngineTask) => {
    await client.tasks.unclaim(task.id);
    await refresh();
    setSelected((t) => (t && t.id === task.id ? { ...t, assignee: null } : t));
  };

  const refresh = useCallback(async () => {
    try {
      setTasks(await client.tasks.inbox(persona.groups, mine ? persona.id : null));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [persona, mine]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, [refresh]);

  const open = async (task: EngineTask) => {
    setSelected(task);
    const [vars, candidateGroups] = await Promise.all([client.tasks.variables(task.id), client.tasks.groups(task.id)]);
    setContext(vars);
    setGroups(candidateGroups);
  };

  const complete = async (values: Record<string, unknown>) => {
    if (!selected) return;
    setBusy(true);
    try {
      await client.tasks.complete(selected.id, values);
      setSelected(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const { byKey } = useForms();
  const form = selected ? byKey(selected.formKey) : undefined;
  const overdue = tasks.filter(isOverdue).length;

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6">
            {persona.name}'s inbox
            <Chip size="small" label={tasks.length} sx={{ ml: 1 }} />
            {overdue > 0 && <Chip size="small" color="error" label={`${overdue} overdue`} sx={{ ml: 1 }} />}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {persona.groups.length ? `Queues: ${persona.groups.map(groupLabel).join(', ')}` : 'Every open task in the system'}
          </Typography>
        </Box>
        <IconButton onClick={refresh} aria-label="refresh">
          <RefreshIcon />
        </IconButton>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}

      <Paper variant="outlined">
        <List disablePadding>
          {tasks.map((task) => (
            <ListItemButton key={task.id} divider onClick={() => open(task)} selected={selected?.id === task.id}>
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <span>{task.name}</span>
                    {task.priority >= 80 && <Chip size="small" color="warning" label="high priority" />}
                    {isOverdue(task) && <Chip size="small" color="error" label="overdue" />}
                    {task.assignee && <Chip size="small" color={task.assignee === persona.id ? 'primary' : 'default'} variant="outlined" label={task.assignee === persona.id ? 'yours' : `${personName(task.assignee)} is on it`} data-testid="assignee-chip" />}
                  </Stack>
                }
                secondary={`${task.processDefinitionId.split(':')[0]} · created ${relative(task.createTime)}${
                  task.dueDate ? ` · due ${new Date(task.dueDate).toLocaleTimeString()}` : ''
                }`}
              />
            </ListItemButton>
          ))}
          {tasks.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              Nothing waiting. Start a case from the Start tab.
            </Typography>
          )}
        </List>
      </Paper>

      <Drawer
        anchor="right"
        open={selected !== null}
        onClose={() => setSelected(null)}
        // Wide enough for the form's columns: a multi-column form gets a page-like drawer, a form
        // designed for a desktop screen ("opens as a full page") takes the whole width
        slotProps={{ paper: { sx: { width: { xs: '100%', sm: form && opensAsPage(form.uiSchema) ? '100%' : form && columnsOf(form.uiSchema) >= 2 ? Math.min(1100, 520 + 300 * (columnsOf(form.uiSchema) - 1)) : 520 }, maxWidth: form && opensAsPage(form.uiSchema) ? 1600 : undefined, p: 2 } } }}
      >
        {selected && (
          <Stack spacing={2}>
            <Stack direction="row" sx={{ alignItems: 'flex-start' }}>
              <Box sx={{ flexGrow: 1 }}>
                <Typography variant="h6">{selected.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {groups.map(groupLabel).join(', ')}
                  {selected.assignee && ` · picked up by ${personName(selected.assignee)}`}
                  {selected.dueDate && ` · due ${new Date(selected.dueDate).toLocaleString()}`}
                </Typography>
              </Box>
              {mine && !selected.assignee && (
                <Button size="small" variant="outlined" onClick={() => pickUp(selected)} data-testid="pick-up" sx={{ mr: 1, whiteSpace: 'nowrap' }}>
                  Pick up
                </Button>
              )}
              {mine && selected.assignee === persona.id && (
                <Button size="small" variant="text" onClick={() => putBack(selected)} data-testid="put-back" sx={{ mr: 1, whiteSpace: 'nowrap' }}>
                  Put back in the queue
                </Button>
              )}
              <IconButton onClick={() => setSelected(null)} aria-label="close">
                <CloseIcon />
              </IconButton>
            </Stack>
            {selected.assignee && selected.assignee !== persona.id && <Alert severity="info">{personName(selected.assignee)} has picked this task up. You can still complete it, or ask them.</Alert>}
            {claimError && <Alert severity="warning">{claimError}</Alert>}
            {form ? (
              <FormView form={form} caseData={context} submitLabel="Complete task" busy={busy} onSubmit={complete} />
            ) : (
              <FormView
                form={{ key: 'generic', title: selected.name, context: Object.keys(context), schema: { type: 'object', properties: {} }, uiSchema: {} }}
                caseData={context}
                submitLabel="Complete task"
                busy={busy}
                onSubmit={complete}
              />
            )}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
}
