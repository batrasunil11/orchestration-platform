// The cases of a process in a grid: subject, status, step, queue, who has it, due, started, plus the
// configured case data columns. Filters by status and by case data, search across everything, CSV export,
// a row click opens the case.
import { useMemo, useRef, useState } from 'react';
import { Box, Button, Chip, IconButton, MenuItem, Stack, TextField, Tooltip, Typography, useTheme } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import DownloadIcon from '@mui/icons-material/Download';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, GridApi, GridReadyEvent, ICellRendererParams, RowClickedEvent } from 'ag-grid-community';
import { groupLabel, type DashboardConfig, type DirectoryUser } from '@orchestration/client';
import { filterRows, statusFilters, valuesSeen, type CaseFilter, type CaseRow, type StatusFilter } from './caseModel';
import { columnLabel, filterLabel } from './config';
import { cellText, gridTheme, when } from './grid';
import { personName } from './snapshot';
import type { Viewer } from './viewer';

export interface CaseGridProps {
  rows: CaseRow[] | null;
  config: DashboardConfig;
  viewer: Viewer;
  people?: DirectoryUser[];
  /** Initial status filter (default: open cases) */
  initialStatus?: StatusFilter;
  /** Shows a process column and filter (for a grid over every process) */
  processes?: { key: string; name: string }[];
  onOpen?: (row: CaseRow) => void;
  onRefresh?: () => void;
  selectedId?: string | null;
  height?: number | string;
  title?: string;
  /** Hides the title and count (the block is embedded somewhere that names it) */
  bare?: boolean;
}

const StatusCell = ({ data }: ICellRendererParams<CaseRow>) =>
  data ? (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', height: '100%' }}>
      <Chip size="small" label={data.statusLabel} color={data.configured?.colour ?? (data.status === 'person' ? 'primary' : data.status === 'completed' ? 'success' : data.status === 'suspended' ? 'warning' : 'default')} variant={data.status === 'person' || data.configured ? 'filled' : 'outlined'} />
      {data.overdue && <Chip size="small" color="error" label="overdue" />}
    </Stack>
  ) : null;

export function CaseGrid({ rows, config, viewer, people = [], initialStatus = 'open', processes, onOpen, onRefresh, selectedId, height = 480, title = 'Cases', bare }: CaseGridProps) {
  const theme = useTheme();
  const api = useRef<GridApi<CaseRow> | null>(null);
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [processKey, setProcessKey] = useState('');
  const [search, setSearch] = useState('');
  const [variables, setVariables] = useState<Record<string, string>>({});

  const filter: CaseFilter = useMemo(() => ({ processKey, status, search, variables, viewer: { user: viewer.user, groups: viewer.groups } }), [processKey, status, search, variables, viewer.user, viewer.groups]);
  const visible = useMemo(() => (rows ? filterRows(rows, filter) : []), [rows, filter]);
  const filters = useMemo(() => [...(viewer.user ? [{ value: 'mine' as StatusFilter, label: 'Mine (my tasks and queues)' }] : []), ...statusFilters(config.statuses)], [config.statuses, viewer.user]);

  const columns = useMemo<ColDef<CaseRow>[]>(() => {
    const base: ColDef<CaseRow>[] = [
      { headerName: 'Subject', field: 'subject', flex: 1.4, minWidth: 180, cellStyle: { fontWeight: 500 } },
      ...(processes ? [{ headerName: 'Process', field: 'processName', flex: 1, minWidth: 150 } as ColDef<CaseRow>] : []),
      { headerName: 'Status', colId: 'status', valueGetter: (p) => p.data?.statusLabel, cellRenderer: StatusCell, flex: 1.1, minWidth: 190 },
      { headerName: 'Current step', colId: 'step', valueGetter: (p) => (p.data?.ended ? '' : (p.data?.currentSteps.join(', ') ?? '')), flex: 1.2, minWidth: 160 },
      { headerName: 'Waiting on', colId: 'queue', valueGetter: (p) => (p.data ? [p.data.queues.map(groupLabel).join(', '), p.data.assignee ? `(${personName(people, p.data.assignee)})` : ''].filter(Boolean).join(' ') : ''), flex: 1, minWidth: 150 },
      { headerName: 'Due', colId: 'due', valueGetter: (p) => p.data?.dueDate ?? '', valueFormatter: (p) => when(p.value as string), cellStyle: (p) => (p.data?.overdue ? { color: theme.palette.error.main } : null), width: 110 },
      { headerName: 'Started', field: 'started', valueFormatter: (p) => when(p.value as string), width: 110, sort: 'desc' }
    ];
    const extra: ColDef<CaseRow>[] = config.columns.map((c) => ({
      headerName: columnLabel(c),
      colId: `var:${c.field}`,
      valueGetter: (p) => p.data?.variables[c.field],
      valueFormatter: (p) => cellText(p.value, c.type),
      type: c.type === 'number' || c.type === 'amount' ? 'rightAligned' : undefined,
      minWidth: 120,
      flex: 0.8
    }));
    return [...base, ...extra];
  }, [config.columns, processes, people, theme.palette.error.main]);

  const exportCsv = () => api.current?.exportDataAsCsv({ fileName: `${config.processKey || 'cases'}-${new Date().toISOString().slice(0, 10)}.csv` });

  return (
    <Stack spacing={1} data-testid="case-grid">
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        {!bare && (
          <Typography variant="subtitle1" sx={{ mr: 'auto' }}>
            {title}
            {rows && <Chip size="small" label={visible.length} sx={{ ml: 1 }} data-testid="case-count" />}
          </Typography>
        )}
        {processes && (
          <TextField select size="small" label="Process" value={processKey} onChange={(e) => setProcessKey(e.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="">All processes</MenuItem>
            {processes.map((p) => (
              <MenuItem key={p.key} value={p.key}>
                {p.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField select size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} sx={{ minWidth: 190 }} slotProps={{ htmlInput: { 'data-testid': 'status-filter' } }}>
          {filters.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        {config.filters.map((f) => {
          const label = filterLabel(f);
          const options = f.options?.length ? f.options.map((o) => ({ value: o.value, label: o.label ?? o.value })) : f.type === 'text' || f.type === 'number' ? null : valuesSeen(rows ?? [], f.field).map((v) => ({ value: v, label: v }));
          return options ? (
            <TextField key={f.field} select size="small" label={label} value={variables[f.field] ?? ''} onChange={(e) => setVariables((v) => ({ ...v, [f.field]: e.target.value }))} sx={{ minWidth: 160 }} slotProps={{ htmlInput: { 'data-testid': `filter-${f.field}` } }}>
              <MenuItem value="">Any</MenuItem>
              {options.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <TextField key={f.field} size="small" label={label} value={variables[f.field] ?? ''} onChange={(e) => setVariables((v) => ({ ...v, [f.field]: e.target.value }))} sx={{ minWidth: 160 }} slotProps={{ htmlInput: { 'data-testid': `filter-${f.field}` } }} />
          );
        })}
        <TextField size="small" label="Search" placeholder="anything in a row" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 200 }} />
        <Tooltip title="Download what is shown as CSV">
          <span>
            <Button size="small" startIcon={<DownloadIcon />} onClick={exportCsv} disabled={!visible.length} data-testid="export-csv">
              CSV
            </Button>
          </span>
        </Tooltip>
        {onRefresh && (
          <IconButton onClick={onRefresh} aria-label="refresh cases" size="small">
            <RefreshIcon />
          </IconButton>
        )}
      </Stack>
      <Box sx={{ height, width: '100%', position: 'relative' }} data-testid="cases-table">
        {rows === null && (
          <Typography variant="body2" color="text.secondary" sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1, bgcolor: 'background.paper' }}>
            Loading…
          </Typography>
        )}
        <AgGridReact<CaseRow>
          theme={gridTheme(theme)}
          rowData={visible}
          columnDefs={columns}
          getRowId={(p) => p.data.id}
          defaultColDef={{ sortable: true, resizable: true, filter: true, suppressHeaderMenuButton: false }}
          onGridReady={(e: GridReadyEvent<CaseRow>) => {
            api.current = e.api;
          }}
          onRowClicked={(e: RowClickedEvent<CaseRow>) => e.data && onOpen?.(e.data)}
          rowSelection={{ mode: 'singleRow', checkboxes: false, enableClickSelection: true }}
          rowClassRules={{ 'case-grid-selected': (p) => p.data?.id === selectedId }}
          overlayNoRowsTemplate={'<span style="padding:12px">No cases match. Start one, or widen the filters.</span>'}
          suppressCellFocus
          animateRows={false}
        />
      </Box>
    </Stack>
  );
}
