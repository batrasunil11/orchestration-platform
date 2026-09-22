import { useMemo } from 'react';
import Form from '@rjsf/mui';
import validator from '@rjsf/validator-ajv8';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { Box, Button, Stack, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import type { FormRendererProps } from './FormRenderer';
import { PLATFORM_FIELDS, PLATFORM_WIDGETS } from './widgets';
import { LayoutObjectFieldTemplate } from './LayoutTemplate';

const TEMPLATES = { ObjectFieldTemplate: LayoutObjectFieldTemplate };

type SchemaFormProps = FormRendererProps;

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

/** Every field the schema defines, including those shown under a condition */
function fieldNames(schema: Record<string, unknown>): string[] {
  const names = Object.keys((schema.properties as object | undefined) ?? {});
  ((schema.allOf as { then?: { properties?: object } }[] | undefined) ?? []).forEach((block) => names.push(...Object.keys(block.then?.properties ?? {})));
  return names;
}

// JSON Schema form (react-jsonschema-form with the MUI theme) plus a read-only context table.
// Fields whose name matches a case variable start with that value, so a task form edits case data.
export function SchemaForm({ form, context = {}, submitLabel, busy, onSubmit }: SchemaFormProps) {
  const contextRows = form.context.filter((name) => name in context);
  const initial = useMemo(
    () => Object.fromEntries(fieldNames(form.schema).filter((name) => context[name] !== undefined && context[name] !== null).map((name) => [name, context[name]])),
    [form, context]
  );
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
        formData={initial}
        validator={validator}
        widgets={PLATFORM_WIDGETS}
        fields={PLATFORM_FIELDS}
        templates={TEMPLATES}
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
