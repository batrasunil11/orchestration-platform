// One case in detail: the diagram with progress, the timeline, the open task's form, all case data,
// and the actions a supervisor may take.
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tabs,
  TextField,
  Typography
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { groupLabel, type DirectoryUser, type EngineTask, type HistoricActivity } from '@orchestration/client';
import { TaskForm, useClient } from '@orchestration/forms';
import { CaseDiagram } from './CaseDiagram';
import { canWork, STATUS_COLOR, type CaseRow } from './caseModel';
import { personName } from './snapshot';
import type { Viewer } from './viewer';

export interface CaseDetailProps {
  row: CaseRow;
  /** Who is looking: decides which tasks can be worked here and whether the supervisor actions show */
  viewer: Viewer;
  /** The directory, for names instead of ids */
  people?: DirectoryUser[];
  /** Bundled forms to fall back on for tasks whose form key was never published */
  fallbackForms?: Parameters<typeof TaskForm>[0]['fallbackForms'];
  onChanged: () => Promise<void> | void;
  onClose?: () => void;
  /** Whether to draw the diagram with the progress (default: yes) */
  diagram?: boolean;
}

const TYPE_LABELS: Record<string, string> = {
  startEvent: 'Started',
  endEvent: 'Ended',
  userTask: 'Human task',
  serviceTask: 'System step',
  callActivity: 'Sub-case',
  boundaryEvent: 'Timer / event',
  intermediateCatchEvent: 'Wait',
  exclusiveGateway: 'Decision',
  parallelGateway: 'Parallel',
  inclusiveGateway: 'Decision'
};

const SKIP_TYPES = new Set(['sequenceFlow']);

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');

function duration(ms: number | null): string {
  if (ms === null) return '';
  if (ms < 1000) return '<1 s';
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)} min`;
  return `${(ms / 3600000).toFixed(1)} h`;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Steps a supervisor may move the case to: the tasks and system steps of the definition */
function stepsOf(xml: string | null): { id: string; name: string }[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const steps: { id: string; name: string }[] = [];
  ['userTask', 'serviceTask', 'callActivity', 'scriptTask', 'receiveTask'].forEach((type) =>
    Array.from(doc.getElementsByTagNameNS('*', type)).forEach((e) => steps.push({ id: e.getAttribute('id') ?? '', name: e.getAttribute('name') || (e.getAttribute('id') ?? '') }))
  );
  return steps;
}

interface TimelineEntry extends HistoricActivity {
  depth: number;
}

export function CaseDetail({ row, viewer, people = [], fallbackForms, onChanged, onClose, diagram = true }: CaseDetailProps) {
  const client = useClient();
  const [tab, setTab] = useState(0);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [xml, setXml] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [activities, source] = await Promise.all([client.cases.activities(row.id).catch(() => []), diagram ? client.cases.definitionXml(row.processDefinitionId).catch(() => null) : Promise.resolve(null)]);
    // Sub-cases (call activities) keep their own history; show it nested under the calling step
    const entries: TimelineEntry[] = [];
    for (const a of activities) {
      entries.push({ ...a, depth: 0 });
      if (a.calledProcessInstanceId) {
        const sub = await client.cases.activities(a.calledProcessInstanceId).catch(() => []);
        sub.forEach((s) => entries.push({ ...s, depth: 1 }));
      }
    }
    setTimeline(entries);
    setXml(source);
  }, [client, row.id, row.processDefinitionId, diagram]);

  const stamp = `${row.status}|${row.currentSteps.join('|')}|${row.assignee}|${row.dueDate}`;
  useEffect(() => {
    load();
  }, [load, stamp]);

  const own = timeline.filter((e) => e.depth === 0);
  const done = own.filter((e) => e.endTime).map((e) => e.activityId);
  const current = own.filter((e) => !e.endTime).map((e) => e.activityId);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      setMessage({ ok: true, text: label });
      await onChanged();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5} data-testid="case-detail">
      <Stack direction="row" sx={{ alignItems: 'flex-start' }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6">{row.subject}</Typography>
          <Typography variant="body2" color="text.secondary">
            {row.processName} · started {new Date(row.started).toLocaleString()} · case {row.id.slice(0, 8)}
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }}>
            <Chip size="small" label={row.statusLabel} color={row.configured?.colour ?? STATUS_COLOR[row.status]} data-testid="case-status" />
            {row.overdue && <Chip size="small" color="error" label="overdue" />}
            {row.assignee && <Chip size="small" variant="outlined" label={`${personName(people, row.assignee)} has it`} />}
          </Stack>
        </Box>
        {onClose && (
          <IconButton onClick={onClose} aria-label="close">
            <CloseIcon />
          </IconButton>
        )}
      </Stack>
      {message && (
        <Alert severity={message.ok ? 'success' : 'error'} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable">
        <Tab label="Overview" />
        <Tab label={row.tasks.length ? `Form (${row.tasks.length})` : 'Form'} />
        <Tab label="Data" />
        <Tab label="Actions" />
      </Tabs>

      {tab === 0 && (
        <Stack spacing={1.5}>
          {diagram && <CaseDiagram xml={xml} done={done} current={current} />}
          <Typography variant="subtitle2">What happened</Typography>
          <Table size="small" data-testid="case-timeline">
            <TableBody>
              {timeline
                .filter((e) => !SKIP_TYPES.has(e.activityType))
                .map((e) => (
                  <TableRow key={e.id}>
                    <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary', width: 90 }}>{time(e.startTime)}</TableCell>
                    <TableCell sx={{ pl: e.depth ? 4 : undefined }}>
                      {e.activityName || e.activityId}
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                        {TYPE_LABELS[e.activityType] ?? e.activityType}
                        {e.assignee ? ` · ${personName(people, e.assignee)}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {e.endTime ? duration(e.durationInMillis) : <Chip size="small" color="primary" label="in progress" />}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Stack>
      )}

      {tab === 1 && (
        <Stack spacing={2}>
          {row.tasks.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {row.ended ? 'This case has ended.' : 'No task is waiting on a person right now.'}
            </Typography>
          )}
          {row.tasks.map((task) =>
            canWork(viewer, row.queues, task.assignee) ? (
              <TaskForm key={task.id} taskId={task.id} fallbackForms={fallbackForms} onCompleted={() => run('Task completed.', async () => undefined)} onError={(e) => setMessage({ ok: false, text: e.message })} />
            ) : (
              <Box key={task.id}>
                <Typography variant="subtitle1">{task.name}</Typography>
                <Alert severity="info">This task sits in the {row.queues.map(groupLabel).join(' / ') || 'unassigned'} queue. Someone in that queue works it.</Alert>
              </Box>
            )
          )}
        </Stack>
      )}

      {tab === 2 && (
        <Table size="small" data-testid="case-data">
          <TableBody>
            {Object.entries(row.variables)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([name, value]) => (
                <TableRow key={name}>
                  <TableCell sx={{ color: 'text.secondary', width: '40%', fontFamily: 'monospace', fontSize: 12 }}>{name}</TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>{formatValue(value)}</TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      )}

      {tab === 3 && (
        <ActionsPanel row={row} viewer={viewer} people={people} busy={busy} steps={stepsOf(xml)} current={current} run={run} />
      )}
    </Stack>
  );
}

/** The messages the case is waiting for: one button each (a pause, "documents received", a regeneration) */
function MessagesPanel({ caseId, busy, run }: { caseId: string; busy: boolean; run: (done: string, action: () => Promise<unknown>) => void }) {
  const client = useClient();
  const [waiting, setWaiting] = useState<{ name: string; activityId: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    client.cases.messages(caseId).then((m) => !cancelled && setWaiting(m)).catch(() => !cancelled && setWaiting([]));
    return () => {
      cancelled = true;
    };
  }, [client, caseId, busy]);
  if (!waiting.length) return null;
  return (
    <Stack spacing={1} data-testid="case-messages">
      <Typography variant="subtitle2">Messages the case is waiting for</Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {waiting.map((m) => (
          <Button key={`${m.name}-${m.activityId}`} variant="outlined" disabled={busy} onClick={() => run(`Message "${m.name}" sent.`, () => client.cases.sendMessage(caseId, m.name))} data-testid={`send-message-${m.name}`}>
            Send “{m.name}”
          </Button>
        ))}
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Other systems send the same with POST /api/cases/{'{'}id{'}'}/messages/{'{'}name{'}'}.
      </Typography>
    </Stack>
  );
}

function ActionsPanel({
  row,
  viewer,
  people,
  busy,
  steps,
  current,
  run
}: {
  row: CaseRow;
  viewer: Viewer;
  people: DirectoryUser[];
  busy: boolean;
  steps: { id: string; name: string }[];
  current: string[];
  run: (label: string, action: () => Promise<unknown>) => Promise<void>;
}) {
  const client = useClient();
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');
  const [reason, setReason] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [target, setTarget] = useState('');

  if (row.ended) {
    return (
      <Typography variant="body2" color="text.secondary">
        This case has ended; nothing more can be done with it.
      </Typography>
    );
  }
  if (!viewer.supervisor) {
    return <Alert severity="info">Reassigning, suspending, cancelling and moving cases need a supervisor.</Alert>;
  }
  const task = row.tasks[0];
  return (
    <Stack spacing={2} divider={<Divider />}>
      {task && (
        <Stack spacing={1}>
          <Typography variant="subtitle2">Task: {task.name}</Typography>
          <Stack direction="row" spacing={1}>
            <TextField select={people.length > 0} size="small" label={people.length ? 'Assign to' : 'Assign to (user id)'} value={assignee} onChange={(e) => setAssignee(e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { 'data-testid': 'assign-to' } }}>
              {people.map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.name}
                  {u.title ? ` · ${u.title}` : ''}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" disabled={busy || !assignee.trim()} onClick={() => run(`Assigned to ${personName(people, assignee.trim())}.`, () => client.tasks.update(task.id, { assignee: assignee.trim() }))}>
              Assign
            </Button>
            <Button disabled={busy || !task.assignee} onClick={() => run('Back in the queue.', () => client.tasks.update(task.id, { assignee: null }))}>
              Unassign
            </Button>
          </Stack>
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="Due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} sx={{ flex: 1 }} slotProps={{ inputLabel: { shrink: true } }} />
            <Button variant="outlined" disabled={busy || !due} onClick={() => run('Due date changed.', () => client.tasks.update(task.id, { dueDate: new Date(due).toISOString() }))}>
              Set due date
            </Button>
          </Stack>
        </Stack>
      )}
      <MessagesPanel caseId={row.id} busy={busy} run={run} />
      <Stack spacing={1}>
        <Typography variant="subtitle2">Case</Typography>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {row.status === 'suspended' ? (
            <Button variant="outlined" disabled={busy} onClick={() => run('Case resumed.', () => client.cases.suspend(row.id, false))}>
              Resume
            </Button>
          ) : (
            <Button variant="outlined" disabled={busy} onClick={() => run('Case suspended; no step will run until it is resumed.', () => client.cases.suspend(row.id, true))}>
              Suspend
            </Button>
          )}
          {!confirmCancel ? (
            <Button color="error" disabled={busy} onClick={() => setConfirmCancel(true)}>
              Cancel case…
            </Button>
          ) : (
            <>
              <TextField size="small" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button color="error" variant="contained" disabled={busy || !reason.trim()} onClick={() => run('Case cancelled.', () => client.cases.cancel(row.id, reason.trim()))}>
                Confirm cancel
              </Button>
              <Button disabled={busy} onClick={() => setConfirmCancel(false)}>
                Keep
              </Button>
            </>
          )}
        </Stack>
      </Stack>
      {steps.length > 0 && current.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="subtitle2">Move to another step</Typography>
          <Typography variant="caption" color="text.secondary">
            Cancels the current step ({current.join(', ')}) and continues from the chosen one. For correcting a case that went the wrong way.
          </Typography>
          <Stack direction="row" spacing={1}>
            <TextField select size="small" label="Step" value={target} onChange={(e) => setTarget(e.target.value)} sx={{ flex: 1 }}>
              {steps.map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" disabled={busy || !target} onClick={() => run('Case moved.', () => client.cases.move(row.id, current, target))}>
              Move
            </Button>
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
