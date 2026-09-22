// Rich controls the form builder can place, and the seam for an organisation's own components.
//
// A form definition names a control (`"ui:widget": "richText"`, `"ui:field": "grid"`); this file maps
// the name to a React component. The demo ships simple open-source stand-ins. To use a rich text editor
// such as CKEditor, or a data grid such as AG Grid, implement the component against the same props and
// register it under the same name here; nothing in the builder, the definitions or the screens changes.
import { Box, Button, IconButton, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import type { FieldProps, RegistryFieldsType, RegistryWidgetsType, WidgetProps } from '@rjsf/utils';

/** Rich text: stand-in is a plain multi-line box storing the text as typed. */
export function RichTextWidget({ id, label, value, required, disabled, readonly, onChange, rawErrors }: WidgetProps) {
  return (
    <TextField
      id={id}
      label={label}
      required={required}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      disabled={disabled || readonly}
      error={Boolean(rawErrors?.length)}
      multiline
      minRows={4}
      fullWidth
      helperText="Formatted text. The demo shows a plain text box; a rich text editor component registers under the same name."
    />
  );
}

interface Column {
  name: string;
  title: string;
  type: 'number' | 'string';
}

/** Table (rows with columns): stand-in is an editable MUI table; a data grid component registers under the same name. */
export function GridField({ schema, formData, onChange, required, disabled, readonly, fieldPathId }: FieldProps) {
  const items = (schema.items ?? {}) as { properties?: Record<string, { type?: string; title?: string }> };
  const columns: Column[] = Object.entries(items.properties ?? {}).map(([name, s]) => ({ name, title: s.title ?? name, type: s.type === 'number' || s.type === 'integer' ? 'number' : 'string' }));
  const rows: Record<string, unknown>[] = Array.isArray(formData) ? formData : [];
  const locked = disabled || readonly;
  const update = (next: Record<string, unknown>[]) => onChange(next.length ? next : undefined, fieldPathId.path);
  return (
    <Box id={fieldPathId.$id} data-testid={`grid-${fieldPathId.$id}`}>
      <Typography variant="body1" sx={{ mb: 0.5 }}>
        {schema.title ?? 'Rows'}
        {required && ' *'}
      </Typography>
      <Table size="small" sx={{ border: 1, borderColor: 'divider' }}>
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.name}>{c.title}</TableCell>
            ))}
            <TableCell width={40} />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map((c) => (
                <TableCell key={c.name} sx={{ p: 0.5 }}>
                  <TextField
                    size="small"
                    variant="standard"
                    type={c.type === 'number' ? 'number' : 'text'}
                    value={row[c.name] ?? ''}
                    disabled={locked}
                    onChange={(e) => {
                      const value = c.type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value;
                      update(rows.map((r, j) => (j === i ? { ...r, [c.name]: value } : r)));
                    }}
                    slotProps={{ input: { 'aria-label': `${c.title} row ${i + 1}` } }}
                    fullWidth
                  />
                </TableCell>
              ))}
              <TableCell sx={{ p: 0.5 }}>
                <IconButton size="small" aria-label={`remove row ${i + 1}`} disabled={locked} onClick={() => update(rows.filter((_, j) => j !== i))}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length + 1} sx={{ color: 'text.secondary' }}>
                No rows yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Button size="small" sx={{ mt: 0.5 }} disabled={locked} onClick={() => update([...rows, {}])}>
        Add row
      </Button>
    </Box>
  );
}

export const PLATFORM_WIDGETS: RegistryWidgetsType = { richText: RichTextWidget };
export const PLATFORM_FIELDS: RegistryFieldsType = { grid: GridField };
