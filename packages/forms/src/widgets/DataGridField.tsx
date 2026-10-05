// Data grid (AG Grid Community, MIT): for tables with many rows. Sorting, filtering, column
// resizing, in-cell editing by column type, row selection to delete, totals pinned at the bottom.
// AG Grid Enterprise swaps in by registering its modules here; the control stays the same.
import { useCallback, useMemo, useRef, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, themeQuartz, type ColDef, type GridApi, type GridReadyEvent } from 'ag-grid-community';
import type { FieldProps } from '@rjsf/utils';
import { formatValue } from '../display';
import { columnsOf, type Column } from './GridField';
import type { LookupEntry } from '@orchestration/client';
import { useClient } from '../provider';

ModuleRegistry.registerModules([AllCommunityModule]);

const theme = themeQuartz.withParams({ accentColor: '#005daa', fontFamily: 'inherit', fontSize: 13, headerFontSize: 12, rowHeight: 34, headerHeight: 34, spacing: 6 });

type Row = Record<string, unknown> & { __id: number };

const Blank = () => null;

function colDef(c: Column, lookups: Record<string, LookupEntry[]>, editable: boolean): ColDef<Row> {
  const base: ColDef<Row> = { field: c.name, headerName: c.title, editable, sortable: true, filter: true, resizable: true, flex: 1, minWidth: 110 };
  switch (c.type) {
    case 'number':
      return { ...base, type: 'numericColumn', cellEditor: 'agNumberCellEditor', valueFormatter: (p) => (typeof p.value === 'number' ? p.value.toLocaleString() : '') };
    case 'amount':
      return { ...base, type: 'numericColumn', cellEditor: 'agNumberCellEditor', cellEditorParams: { precision: 2 }, valueFormatter: (p) => (typeof p.value === 'number' ? formatValue(p.value, 'amount') : '') };
    case 'yesNo':
      return { ...base, cellDataType: 'boolean', cellRendererSelector: (p) => (p.node.rowPinned ? { component: Blank } : { component: 'agCheckboxCellRenderer' }), cellEditor: 'agCheckboxCellEditor', minWidth: 90, flex: 0, width: 110 };
    case 'date':
      return { ...base, cellEditor: 'agDateStringCellEditor', valueFormatter: (p) => (p.value ? formatValue(p.value, 'date') : '') };
    case 'choice': {
      const entries = c.lookup ? (lookups[c.lookup] ?? []).map((e) => ({ value: e.value, label: e.label })) : (c.options ?? []);
      const labels = new Map(entries.map((e) => [e.value, e.label]));
      return { ...base, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: entries.map((e) => e.value) }, valueFormatter: (p) => (p.value === undefined || p.value === null ? '' : (labels.get(String(p.value)) ?? String(p.value))) };
    }
    default:
      return base;
  }
}

export function DataGridField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, rawErrors }: FieldProps) {
  const client = useClient();
  const columns = useMemo(() => columnsOf(schema, uiSchema), [schema, uiSchema]);
  const options = (uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {};
  const totals = (options.totals ?? []) as string[];
  const locked = Boolean(disabled || readonly);
  const api = useRef<GridApi<Row> | null>(null);
  const seq = useRef(0);
  const [lookups, setLookups] = useState<Record<string, LookupEntry[]>>({});
  const [selected, setSelected] = useState(0);

  // Rows keep a hidden id so edits land on the right one after sorting
  const rows: Row[] = useMemo(() => (Array.isArray(formData) ? (formData as Record<string, unknown>[]) : []).map((r, i) => ({ __id: i, ...r })), [formData]);
  const commit = useCallback(
    (next: Row[]) => {
      const clean = next.map(({ __id: _id, ...rest }) => rest);
      onChange(clean.length ? clean : undefined, fieldPathId.path);
    },
    [onChange, fieldPathId.path]
  );

  const onReady = (e: GridReadyEvent<Row>) => {
    api.current = e.api;
    columns.filter((c) => c.type === 'choice' && c.lookup).forEach((c) => client.lookups.search(c.lookup!, { limit: 500, all: true }).then((entries) => setLookups((l) => ({ ...l, [c.lookup!]: entries }))));
  };
  const colDefs = useMemo(() => columns.map((c) => colDef(c, lookups, !locked)), [columns, lookups, locked]);
  const pinned = totals.length && rows.length ? [Object.fromEntries(columns.map((c, i) => [c.name, totals.includes(c.name) ? rows.reduce((s, r) => s + (typeof r[c.name] === 'number' ? (r[c.name] as number) : 0), 0) : i === 0 ? 'Total' : undefined]))] : undefined;
  const min = typeof schema.minItems === 'number' ? schema.minItems : 0;
  const max = typeof schema.maxItems === 'number' ? schema.maxItems : Infinity;

  return (
    <Box id={fieldPathId.$id} data-testid={`datagrid-${fieldPathId.$id}`}>
      <Typography variant="body1" sx={{ mb: 0.5 }} color={rawErrors?.length ? 'error' : undefined}>
        {schema.title ?? 'Rows'}
        {required && ' *'}
      </Typography>
      <Box sx={{ height: Math.min(520, 36 + 34 * Math.max(rows.length, 3) + (pinned ? 34 : 0) + 4) }}>
        <AgGridReact<Row>
          theme={theme}
          rowData={rows}
          columnDefs={colDefs}
          getRowId={(p) => String(p.data.__id)}
          onGridReady={onReady}
          rowSelection={locked ? undefined : { mode: 'multiRow', checkboxes: true, headerCheckbox: true, enableClickSelection: false }}
          onSelectionChanged={(e) => setSelected(e.api.getSelectedRows().length)}
          onCellValueChanged={(e) => commit(rows.map((r) => (r.__id === e.data.__id ? { ...e.data } : r)))}
          pinnedBottomRowData={pinned as Row[] | undefined}
          stopEditingWhenCellsLoseFocus
          singleClickEdit
          suppressMovableColumns
          animateRows={false}
        />
      </Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 0.5 }}>
        <Button size="small" disabled={locked || rows.length >= max} onClick={() => commit([...rows, { __id: rows.length + ++seq.current * 1000 }])}>
          Add row
        </Button>
        <Button
          size="small"
          color="error"
          disabled={locked || !selected || rows.length - selected < min}
          onClick={() => {
            const ids = new Set(api.current?.getSelectedRows().map((r) => r.__id) ?? []);
            commit(rows.filter((r) => !ids.has(r.__id)));
            setSelected(0);
          }}
        >
          Remove selected{selected ? ` (${selected})` : ''}
        </Button>
        <Typography variant="caption" color="text.secondary">
          Click a cell to edit; click a header to sort; filter from the header menu.
        </Typography>
        {rawErrors?.length ? (
          <Typography variant="caption" color="error">
            {rawErrors[0]}
          </Typography>
        ) : null}
      </Stack>
    </Box>
  );
}
