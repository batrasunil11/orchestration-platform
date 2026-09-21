import Form from '@rjsf/mui';
import validator from '@rjsf/validator-ajv8';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { Box, Button, Stack, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import type { FormDefinition } from '../usecases/catalog';

interface SchemaFormProps {
  form: FormDefinition;
  /** Process variables; those listed in form.context are shown read-only */
  context?: Record<string, unknown>;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (values: Record<string, unknown>) => void;
}

const labelOf = (name: string) =>
  name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (typeof value === 'number') {
    return value.toLocaleString();
  }
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return String(value);
}

// JSON Schema form (react-jsonschema-form with the MUI theme) plus a read-only context table
export function SchemaForm({ form, context = {}, submitLabel, busy, onSubmit }: SchemaFormProps) {
  const contextRows = form.context.filter((name) => name in context);
  return (
    <Stack spacing={2}>
      {contextRows.length > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Case details
          </Typography>
          <Table size="small">
            <TableBody>
              {contextRows.map((name) => (
                <TableRow key={name}>
                  <TableCell sx={{ color: 'text.secondary', width: '40%', border: 0, py: 0.25 }}>{labelOf(name)}</TableCell>
                  <TableCell sx={{ border: 0, py: 0.25, wordBreak: 'break-word' }}>{formatValue(context[name])}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
      <Form
        schema={form.schema as RJSFSchema}
        uiSchema={{ ...(form.uiSchema as UiSchema), 'ui:submitButtonOptions': { norender: true } }}
        validator={validator}
        onSubmit={({ formData }) => onSubmit(formData as Record<string, unknown>)}
        showErrorList={false}
      >
        <Button type="submit" variant="contained" disabled={busy} sx={{ mt: 1 }}>
          {busy ? 'Working…' : submitLabel}
        </Button>
      </Form>
    </Stack>
  );
}
