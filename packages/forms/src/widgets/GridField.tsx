// Table (rows with typed columns, add / edit / delete, totals) and repeating group (a small form per
// item). Both store an array of objects. The table is the simple MUI one meant for a handful of rows;
// a data grid for many rows registers separately (see index.ts).
import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Checkbox, IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableFooter, TableHead, TableRow, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import type { FieldProps } from '@rjsf/utils';
import type { LookupEntry } from '@orchestration/client';
import { useClient } from '../provider';
import { formatValue } from '../display';
import { parseNumber } from './numbers';

export interface Column {
  name: string;
  title: string;
  type: 'text' | 'number' | 'amount' | 'date' | 'yesNo' | 'choice';
  options?: { value: string; label: string }[];
  lookup?: string;
}

type Row = Record<string, unknown>;

/** Columns of a table field from its item schema and display hints */
export function columnsOf(schema: FieldProps['schema'], uiSchema: FieldProps['uiSchema']): Column[] {
  const items = (schema.items ?? {}) as { properties?: Record<string, Record<string, unknown>> };
  const hints = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined)?.columns ?? {}) as Record<string, { type?: string; lookup?: string }>;
  return Object.entries(items.properties ?? {}).map(([name, s]) => {
    const title = typeof s.title === 'string' ? s.title : name;
    const hint = hints[name];
    if (s.type === 'boolean') return { name, title, type: 'yesNo' };
    if (s.type === 'number' || s.type === 'integer') return { name, title, type: hint?.type === 'amount' ? 'amount' : 'number' };
    if (s.format === 'date') return { name, title, type: 'date' };
    if (Array.isArray(s.enum)) return { name, title, type: 'choice', options: (s.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) })) };
    if (Array.isArray(s.oneOf)) return { name, title, type: 'choice', options: (s.oneOf as { const: unknown; title?: string }[]).map((o) => ({ value: String(o.const), label: String(o.title ?? o.const) })) };
    if (hint?.lookup) return { name, title, type: 'choice', lookup: hint.lookup };
    return { name, title, type: 'text' };
  });
}

/** Choice cell backed by a lookup: options load once, the stored value is resolved to its label */
function LookupSelect({ column, value, locked, onChange, ariaLabel }: { column: Column; value: unknown; locked: boolean; onChange: (v: unknown) => void; ariaLabel: string }) {
  const client = useClient();
  const [entries, setEntries] = useState<LookupEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    client.lookups.search(column.lookup!, { limit: 500, all: true }).then((list) => !cancelled && setEntries(list));
    return () => {
      cancelled = true;
    };
  }, [client, column.lookup]);
  const known = entries.some((e) => e.value === value);
  return (
    <TextField select size="small" variant="standard" value={known ? String(value) : ''} disabled={locked} onChange={(e) => onChange(e.target.value || undefined)} fullWidth slotProps={{ htmlInput: { 'aria-label': ariaLabel } }}>
      <MenuItem value="">
        <em>—</em>
      </MenuItem>
      {!known && value !== undefined && value !== '' && <MenuItem value={String(value)}>{String(value)}</MenuItem>}
      {entries.map((e) => (
        <MenuItem key={e.value} value={e.value}>
          {e.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function CellEditor({ column, value, locked, onChange, ariaLabel }: { column: Column; value: unknown; locked: boolean; onChange: (v: unknown) => void; ariaLabel: string }) {
  const [text, setText] = useState<string | null>(null);
  switch (column.type) {
    case 'yesNo':
      return <Checkbox size="small" checked={Boolean(value)} disabled={locked} onChange={(e) => onChange(e.target.checked)} slotProps={{ input: { 'aria-label': ariaLabel } }} />;
    case 'choice':
      if (column.lookup) return <LookupSelect column={column} value={value} locked={locked} onChange={onChange} ariaLabel={ariaLabel} />;
      return (
        <TextField select size="small" variant="standard" value={value ?? ''} disabled={locked} onChange={(e) => onChange(e.target.value || undefined)} fullWidth slotProps={{ htmlInput: { 'aria-label': ariaLabel } }}>
          <MenuItem value="">
            <em>—</em>
          </MenuItem>
          {(column.options ?? []).map((o) => (
            <MenuItem key={o.value} value={o.value}>
              {o.label}
            </MenuItem>
          ))}
        </TextField>
      );
    case 'date':
      return <TextField size="small" variant="standard" type="date" value={value ?? ''} disabled={locked} onChange={(e) => onChange(e.target.value || undefined)} fullWidth slotProps={{ htmlInput: { 'aria-label': ariaLabel } }} />;
    case 'number':
    case 'amount':
      return (
        <TextField
          size="small"
          variant="standard"
          value={text ?? (column.type === 'amount' ? formatValue(value, 'amount').replace('—', '') : (value ?? ''))}
          disabled={locked}
          onFocus={() => setText(typeof value === 'number' ? String(value) : '')}
          onChange={(e) => {
            setText(e.target.value);
            onChange(parseNumber(e.target.value));
          }}
          onBlur={() => setText(null)}
          fullWidth
          slotProps={{ htmlInput: { 'aria-label': ariaLabel, inputMode: 'decimal', style: { textAlign: 'right' } } }}
        />
      );
    default:
      return <TextField size="small" variant="standard" value={value ?? ''} disabled={locked} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} fullWidth slotProps={{ htmlInput: { 'aria-label': ariaLabel } }} />;
  }
}

function useRows(formData: unknown, onChange: FieldProps['onChange'], fieldPathId: FieldProps['fieldPathId']) {
  const rows: Row[] = Array.isArray(formData) ? (formData as Row[]) : [];
  const update = (next: Row[]) => onChange(next.length ? next : undefined, fieldPathId.path);
  return { rows, update };
}

const limits = (schema: FieldProps['schema']) => ({ min: typeof schema.minItems === 'number' ? schema.minItems : 0, max: typeof schema.maxItems === 'number' ? schema.maxItems : Infinity });

/** Table: one line per row */
export function GridField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, rawErrors }: FieldProps) {
  const columns = useMemo(() => columnsOf(schema, uiSchema), [schema, uiSchema]);
  const totals = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined)?.totals ?? []) as string[];
  const { rows, update } = useRows(formData, onChange, fieldPathId);
  const locked = Boolean(disabled || readonly);
  const { min, max } = limits(schema);
  const sum = (name: string) => rows.reduce((s, r) => s + (typeof r[name] === 'number' ? (r[name] as number) : 0), 0);
  return (
    <Box id={fieldPathId.$id} data-testid={`grid-${fieldPathId.$id}`}>
      <Typography variant="body1" sx={{ mb: 0.5 }} color={rawErrors?.length ? 'error' : undefined}>
        {schema.title ?? 'Rows'}
        {required && ' *'}
      </Typography>
      <Table size="small" sx={{ border: 1, borderColor: 'divider' }}>
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.name} align={c.type === 'number' || c.type === 'amount' ? 'right' : 'left'}>
                {c.title}
              </TableCell>
            ))}
            {!locked && <TableCell width={40} />}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map((c) => (
                <TableCell key={c.name} sx={{ p: locked ? 1 : 0.5, verticalAlign: 'top', whiteSpace: locked ? 'pre-wrap' : undefined }} align={locked && (c.type === 'number' || c.type === 'amount') ? 'right' : 'left'}>
                  {locked ? (
                    // read-only: plain text, so a table of evidence or of the analyst's work reads like a report
                    formatValue(row[c.name], c.type === 'amount' ? 'amount' : c.type === 'yesNo' ? 'yesNo' : c.type === 'date' ? 'date' : 'text')
                  ) : (
                    <CellEditor column={c} value={row[c.name]} locked={locked} ariaLabel={`${c.title} row ${i + 1}`} onChange={(value) => update(rows.map((r, j) => (j === i ? { ...r, [c.name]: value } : r)))} />
                  )}
                </TableCell>
              ))}
              {!locked && (
                <TableCell sx={{ p: 0.5 }}>
                  <IconButton size="small" aria-label={`remove row ${i + 1}`} disabled={rows.length <= min} onClick={() => update(rows.filter((_, j) => j !== i))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </TableCell>
              )}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length + (locked ? 0 : 1)} sx={{ color: 'text.secondary' }}>
                No rows yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {totals.length > 0 && rows.length > 0 && (
          <TableFooter>
            <TableRow>
              {columns.map((c, i) => (
                <TableCell key={c.name} align="right" sx={{ fontWeight: 600, color: 'text.primary' }} data-testid={totals.includes(c.name) ? `total-${c.name}` : undefined}>
                  {totals.includes(c.name) ? formatValue(sum(c.name), c.type === 'amount' ? 'amount' : 'text') : i === 0 ? 'Total' : ''}
                </TableCell>
              ))}
              {!locked && <TableCell />}
            </TableRow>
          </TableFooter>
        )}
      </Table>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 0.5 }}>
        {!locked && (
          <Button size="small" disabled={rows.length >= max} onClick={() => update([...rows, {}])}>
            Add row
          </Button>
        )}
        {(min > 0 || max < Infinity) && (
          <Typography variant="caption" color="text.secondary">
            {min > 0 && max < Infinity ? `${min} to ${max} rows` : min > 0 ? `at least ${min} ${min === 1 ? 'row' : 'rows'}` : `at most ${max} rows`}
          </Typography>
        )}
        {rawErrors?.length ? (
          <Typography variant="caption" color="error">
            {rawErrors[0]}
          </Typography>
        ) : null}
      </Stack>
    </Box>
  );
}

/** Repeating group: a card per item with the sub-fields in two columns */
export function RepeatingField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, rawErrors }: FieldProps) {
  const columns = useMemo(() => columnsOf(schema, uiSchema), [schema, uiSchema]);
  const { rows, update } = useRows(formData, onChange, fieldPathId);
  const locked = Boolean(disabled || readonly);
  const { min, max } = limits(schema);
  const itemLabel = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined)?.itemLabel as string | undefined) ?? 'Item';
  return (
    <Box id={fieldPathId.$id} data-testid={`repeating-${fieldPathId.$id}`}>
      <Typography variant="body1" sx={{ mb: 0.5 }} color={rawErrors?.length ? 'error' : undefined}>
        {schema.title ?? 'Items'}
        {required && ' *'}
      </Typography>
      <Stack spacing={1}>
        {rows.map((row, i) => (
          <Paper key={i} variant="outlined" sx={{ p: 1.5 }}>
            <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
              <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                {itemLabel} {i + 1}
              </Typography>
              <IconButton size="small" aria-label={`remove ${itemLabel.toLowerCase()} ${i + 1}`} disabled={locked || rows.length <= min} onClick={() => update(rows.filter((_, j) => j !== i))}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
              {columns.map((c) => (
                <Box key={c.name}>
                  <Typography variant="caption" color="text.secondary">
                    {c.title}
                  </Typography>
                  <CellEditor column={c} value={row[c.name]} locked={locked} ariaLabel={`${c.title} ${itemLabel.toLowerCase()} ${i + 1}`} onChange={(value) => update(rows.map((r, j) => (j === i ? { ...r, [c.name]: value } : r)))} />
                </Box>
              ))}
            </Box>
          </Paper>
        ))}
        {rows.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            Nothing added yet.
          </Typography>
        )}
      </Stack>
      <Button size="small" sx={{ mt: 0.5 }} disabled={locked || rows.length >= max} onClick={() => update([...rows, {}])}>
        Add {itemLabel.toLowerCase()}
      </Button>
      {rawErrors?.length ? (
        <Typography variant="caption" color="error" sx={{ ml: 1 }}>
          {rawErrors[0]}
        </Typography>
      ) : null}
    </Box>
  );
}
