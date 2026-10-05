// The data of a process while it is being edited: every case data field, who sets it, who reads it, and
// whether it exists by the time the selected step runs. Clicking a step name selects it on the diagram.
import { useMemo, useState } from 'react';
import { Box, Checkbox, Chip, FormControlLabel, Link, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ScheduleIcon from '@mui/icons-material/Schedule';
import { TYPE_LABELS } from '../forms/variables/VariablesPanel';
import { SOURCE_LABELS, type ProcessCatalog } from '../forms/variables/variableCatalog';
import type { ObservedVariable } from '../forms/variables/useVariableCatalog';

interface Props {
  catalog: ProcessCatalog | null;
  /** The element selected on the diagram, if any */
  selectedId: string | null;
  selectedName?: string;
  observed: ObservedVariable[];
  onSelectStep: (elementId: string) => void;
}

const showSample = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function ProcessDataPanel({ catalog, selectedId, selectedName, observed, onSelectStep }: Props) {
  const [search, setSearch] = useState('');
  const [onlyHere, setOnlyHere] = useState(false);
  const here = selectedId && catalog ? new Set(catalog.availableAt[selectedId] ?? []) : null;
  const samples = useMemo(() => new Map(observed.map((o) => [o.name, o])), [observed]);
  const rows = useMemo(() => {
    const list = catalog?.variables ?? [];
    const text = search.trim().toLowerCase();
    return list.filter((v) => (!text || v.name.toLowerCase().includes(text) || v.sources.some((s) => s.step.toLowerCase().includes(text))) && (!onlyHere || !here || here.has(v.name)));
  }, [catalog, search, onlyHere, here]);

  if (!catalog) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
        The data catalogue appears once the diagram is loaded.
      </Typography>
    );
  }
  return (
    <Box data-testid="process-data-panel">
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1, flexWrap: 'wrap' }} useFlexGap>
        <TextField size="small" placeholder="Search a field or a step" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ width: 260 }} />
        {here && <FormControlLabel control={<Checkbox size="small" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} />} label={`Only what exists at “${selectedName ?? selectedId}”`} />}
        <Typography variant="caption" color="text.secondary">
          {catalog.variables.length} fields · {catalog.steps.length} steps. “Exists here” is what some path provides before the selected step runs.
        </Typography>
      </Stack>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            <TableCell>Field</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Set by</TableCell>
            <TableCell>Read by</TableCell>
            {here && <TableCell align="center">Exists here</TableCell>}
            <TableCell>Seen in cases</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((v) => {
            const seen = samples.get(v.name);
            return (
              <TableRow key={v.name} hover data-testid={`data-row-${v.name}`}>
                <TableCell sx={{ fontFamily: 'monospace', fontSize: 12.5 }}>{v.name}</TableCell>
                <TableCell>{TYPE_LABELS[v.type]}</TableCell>
                <TableCell>
                  <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                    {v.sources.map((s, i) => (
                      <Tooltip key={`${s.elementId}-${i}`} title={SOURCE_LABELS[s.kind]}>
                        <Chip size="small" variant="outlined" label={s.step} onClick={s.elementId ? () => onSelectStep(s.elementId) : undefined} clickable={Boolean(s.elementId)} />
                      </Tooltip>
                    ))}
                    {!v.sources.length && (
                      <Typography variant="caption" color="warning.main">
                        nothing sets it
                      </Typography>
                    )}
                  </Stack>
                </TableCell>
                <TableCell>
                  <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                    {v.readBy.map((r, i) => (
                      <Link key={`${r.elementId}-${i}`} component="button" variant="caption" underline="hover" onClick={() => onSelectStep(r.elementId)}>
                        {r.step}
                        {r.how === 'condition' ? ' (condition)' : r.how === 'input' ? ' (input)' : ''}
                      </Link>
                    ))}
                  </Stack>
                </TableCell>
                {here && <TableCell align="center">{here.has(v.name) ? <CheckIcon fontSize="small" color="success" /> : <ScheduleIcon fontSize="small" color="disabled" />}</TableCell>}
                <TableCell sx={{ fontFamily: 'monospace', fontSize: 12, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {seen ? `${seen.cases} case${seen.cases === 1 ? '' : 's'} · ${showSample(seen.sample)}` : ''}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}
