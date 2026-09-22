// The case monitor: every case in a table, filtered by process and status, with a detail drawer
// that shows progress, the open form, the data and the actions.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Chip,
  Drawer,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { listCases, listDefinitions, listOpenActivities, listProcessInstances, listTasks, taskGroups, type ProcessDefinition } from '../api/engine';
import { groupLabel, type Persona } from '../personas';
import { buildRows, filterRows, STATUS_FILTERS, STATUS_LABELS, type CaseFilter, type CaseRow, type CaseStatus } from './caseModel';
import { CaseDetail } from './CaseDetail';

const STATUS_COLOR: Record<CaseStatus, 'primary' | 'default' | 'success' | 'warning'> = {
  person: 'primary',
  system: 'default',
  running: 'default',
  suspended: 'warning',
  completed: 'success',
  cancelled: 'default'
};

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString();
};

export function CaseMonitor({ persona }: { persona: Persona }) {
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [definitions, setDefinitions] = useState<ProcessDefinition[]>([]);
  const [filter, setFilter] = useState<CaseFilter>({ processKey: '', status: 'open', search: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [cases, open, tasks, running, defs] = await Promise.all([
        listCases(),
        listOpenActivities(),
        listTasks([]),
        listProcessInstances(),
        listDefinitions()
      ]);
      const groups = Object.fromEntries(await Promise.all(tasks.map(async (t) => [t.id, await taskGroups(t.id).catch(() => [])])));
      const suspended = new Set(running.filter((p) => p.suspended).map((p) => p.id));
      setRows(buildRows(cases, open, tasks, groups, suspended));
      setDefinitions(defs);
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

  const visible = useMemo(() => (rows ? filterRows(rows, filter) : []), [rows, filter]);
  const selected = rows?.find((r) => r.id === selectedId) ?? null;
  const processes = useMemo(() => {
    const byKey = new Map<string, string>();
    definitions.forEach((d) => byKey.set(d.key, d.name ?? d.key));
    rows?.forEach((r) => byKey.has(r.key) || byKey.set(r.key, r.processName));
    return [...byKey.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [definitions, rows]);

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' } }}>
        <Typography variant="subtitle1" sx={{ flexGrow: 1 }}>
          Cases
          {rows && <Chip size="small" label={visible.length} sx={{ ml: 1 }} />}
        </Typography>
        <TextField select size="small" label="Process" value={filter.processKey} onChange={(e) => setFilter({ ...filter, processKey: e.target.value })} sx={{ minWidth: 220 }}>
          <MenuItem value="">All processes</MenuItem>
          {processes.map(([key, name]) => (
            <MenuItem key={key} value={key}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as CaseFilter['status'] })} sx={{ minWidth: 200 }}>
          {STATUS_FILTERS.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField size="small" label="Search" placeholder="client, trade, step, queue…" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} sx={{ minWidth: 220 }} />
        <IconButton onClick={refresh} aria-label="refresh cases">
          <RefreshIcon />
        </IconButton>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}

      <Paper variant="outlined" sx={{ overflow: 'auto' }}>
        <Table size="small" data-testid="cases-table">
          <TableHead>
            <TableRow>
              <TableCell>Subject</TableCell>
              <TableCell>Process</TableCell>
              <TableCell>Started</TableCell>
              <TableCell>Current step</TableCell>
              <TableCell>Waiting on</TableCell>
              <TableCell>Due</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map((r) => (
              <TableRow key={r.id} hover selected={r.id === selectedId} onClick={() => setSelectedId(r.id)} sx={{ cursor: 'pointer' }}>
                <TableCell sx={{ fontWeight: 500 }}>{r.subject}</TableCell>
                <TableCell>{r.processName}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{when(r.started)}</TableCell>
                <TableCell>{r.ended ? '—' : r.currentSteps.join(', ') || '—'}</TableCell>
                <TableCell>
                  {r.queues.map(groupLabel).join(', ')}
                  {r.assignee ? ` (${r.assignee})` : ''}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap', color: r.overdue ? 'error.main' : undefined }}>{r.dueDate ? when(r.dueDate) : ''}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Chip size="small" label={STATUS_LABELS[r.status]} color={STATUS_COLOR[r.status]} variant={r.status === 'person' ? 'filled' : 'outlined'} />
                  {r.overdue && <Chip size="small" color="error" label="overdue" sx={{ ml: 0.5 }} />}
                </TableCell>
              </TableRow>
            ))}
            {rows && visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    No cases match. Start one from the Start tab, or widen the filters.
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {!rows && !error && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">
                    Loading…
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>

      <Drawer anchor="right" open={selected !== null} onClose={() => setSelectedId(null)} slotProps={{ paper: { sx: { width: { xs: '100%', md: 720 }, p: 2 } } }}>
        {selected && <CaseDetail row={selected} persona={persona} onChanged={refresh} onClose={() => setSelectedId(null)} />}
      </Drawer>
    </Stack>
  );
}
