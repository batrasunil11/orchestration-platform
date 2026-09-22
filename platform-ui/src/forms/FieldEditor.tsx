// Settings of one form field, in business language
import { Stack, TextField, Typography } from '@mui/material';
import { SelectProp, SwitchProp, TextProp } from '../modeler/properties/fields';
import { DEFAULT_COLUMNS, effectiveSpan, fieldNameFrom, FIELD_TYPES, isValidFieldName, type ColumnSpec, type FieldSpec, type FieldType } from './fieldModel';

interface FieldEditorProps {
  field: FieldSpec;
  /** Other fields of the form, for "show only when" */
  others: FieldSpec[];
  /** Columns of the form on a large screen, for the width choice */
  columns: number;
  onChange: (field: FieldSpec) => void;
}

const optionsText = (field: FieldSpec) => (field.options ?? []).map((o) => (o.value === o.label ? o.value : `${o.value} | ${o.label}`)).join('\n');

const parseOptions = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [value, label] = line.split('|').map((s) => s.trim());
      return { value, label: label || value };
    });

const columnsText = (columns: ColumnSpec[] | undefined) => (columns ?? DEFAULT_COLUMNS).map((c) => `${c.name} | ${c.label}${c.type === 'number' ? ' | number' : ''}`).join('\n');

const parseColumns = (text: string): ColumnSpec[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, label, type] = line.split('|').map((s) => s.trim());
      return { name: fieldNameFrom(name) || name, label: label || name, type: type === 'number' ? 'number' : 'text' };
    });

export function FieldEditor({ field, others, columns, onChange }: FieldEditorProps) {
  const update = (changes: Partial<FieldSpec>) => onChange({ ...field, ...changes });
  const hasOptions = field.type === 'select' || field.type === 'multiselect';
  if (field.type === 'section') {
    return (
      <Stack spacing={1.5}>
        <Typography variant="subtitle2">Section heading</Typography>
        <TextProp label="Heading" value={field.label} onCommit={(label) => update({ label })} helper="Shown across the form; the fields after it belong to this section." />
        <TextProp label="Description" value={field.help} onCommit={(help) => update({ help: help || undefined })} helper="Optional line under the heading." />
      </Stack>
    );
  }
  const span = effectiveSpan(field, columns);
  return (
    <Stack spacing={1.5}>
      <TextProp
        label="Label"
        value={field.label}
        onCommit={(label) => {
          // The technical name follows the label until it is edited by hand
          const derived = field.name === fieldNameFrom(field.label) || !field.name;
          update({ label, name: derived ? fieldNameFrom(label) || field.name : field.name });
        }}
        helper="What people see."
      />
      <TextProp
        label="Field name"
        value={field.name}
        mono
        error={!isValidFieldName(field.name)}
        onCommit={(name) => isValidFieldName(name) && update({ name })}
        helper="Becomes the case data field; rules tables and conditions refer to it by this name."
      />
      <SelectProp
        label="Type"
        value={field.type}
        options={FIELD_TYPES.map((t) => ({ value: t.value, label: t.label, hint: t.description }))}
        onChange={(type) => update({ type: type as FieldType, options: hasOptions || type === 'select' || type === 'multiselect' ? (field.options ?? [{ value: 'OPTION_A', label: 'Option A' }, { value: 'OPTION_B', label: 'Option B' }]) : field.options })}
      />
      <SwitchProp label="Required" checked={field.required} onChange={(required) => update({ required })} />
      {columns > 1 && (
        <SelectProp
          label="Width"
          value={String(span)}
          options={Array.from({ length: columns }, (_, i) => i + 1).map((n) => ({ value: String(n), label: n === columns ? `Full width (${n} columns)` : n === 1 ? '1 column' : `${n} columns` }))}
          onChange={(v) => update({ span: Number(v) })}
          helper="On large screens. Medium screens show at most 2 columns, small screens 1."
        />
      )}
      {hasOptions && (
        <TextField
          size="small"
          label="Options, one per line"
          multiline
          minRows={3}
          value={optionsText(field)}
          onChange={(e) => update({ options: parseOptions(e.target.value) })}
          helperText={'Write VALUE | Label to store one thing and show another, e.g. REJECT | Reject the request'}
          slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
        />
      )}
      {field.type === 'select' && <SwitchProp label="Radio buttons instead of a drop-down" checked={Boolean(field.radio)} onChange={(radio) => update({ radio })} />}
      {field.type === 'table' && (
        <TextField
          size="small"
          label="Columns, one per line"
          multiline
          minRows={3}
          defaultValue={columnsText(field.columns)}
          onBlur={(e) => update({ columns: parseColumns(e.target.value) })}
          helperText="name | Label | number  (leave the third part out for text)"
          slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
        />
      )}
      {field.type === 'richText' && (
        <Typography variant="caption" color="text.secondary">
          Rendered by the rich text control registered in forms/widgets.tsx (a plain text box in the demo; a rich text editor in production).
        </Typography>
      )}
      {field.type === 'number' && (
        <Stack direction="row" spacing={1}>
          <TextField size="small" label="Minimum" type="number" value={field.min ?? ''} onChange={(e) => update({ min: e.target.value === '' ? undefined : Number(e.target.value) })} />
          <TextField size="small" label="Maximum" type="number" value={field.max ?? ''} onChange={(e) => update({ max: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </Stack>
      )}
      {(field.type === 'text' || field.type === 'longText') && (
        <Stack direction="row" spacing={1}>
          <TextField size="small" label="Min length" type="number" value={field.minLength ?? ''} onChange={(e) => update({ minLength: e.target.value === '' ? undefined : Number(e.target.value) })} />
          <TextField size="small" label="Max length" type="number" value={field.maxLength ?? ''} onChange={(e) => update({ maxLength: e.target.value === '' ? undefined : Number(e.target.value) })} />
          {field.type === 'longText' && (
            <TextField size="small" label="Rows" type="number" value={field.rows ?? 3} onChange={(e) => update({ rows: Math.max(1, Number(e.target.value) || 3) })} sx={{ width: 100 }} />
          )}
        </Stack>
      )}
      {field.type === 'table' ? null : field.type !== 'multiselect' ? (
        <TextProp label="Default value" value={field.defaultValue} onCommit={(v) => update({ defaultValue: v || undefined })} helper={field.type === 'boolean' ? 'true or false' : field.type === 'select' ? 'One of the option values' : undefined} />
      ) : (
        <TextProp
          label="Ticked by default"
          value={(field.defaultValues ?? []).join(', ')}
          onCommit={(v) =>
            update({
              defaultValues: v
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            })
          }
          helper="Comma-separated option values."
        />
      )}
      {field.type === 'text' && (
        <TextProp label="Must match pattern (optional)" value={field.pattern} mono onCommit={(pattern) => update({ pattern: pattern || undefined })} helper="A regular expression, for example ^[A-Z0-9]{20}$ for an LEI." />
      )}
      <TextProp label="Help text" value={field.help} onCommit={(help) => update({ help: help || undefined })} helper="Shown under the field." />
      {(field.type === 'text' || field.type === 'longText' || field.type === 'number') && (
        <TextProp label="Placeholder" value={field.placeholder} onCommit={(placeholder) => update({ placeholder: placeholder || undefined })} />
      )}
      <Typography variant="subtitle2" sx={{ pt: 1 }}>
        Show only when
      </Typography>
      <Stack direction="row" spacing={1}>
        <SelectProp
          label="Field"
          value={field.showWhen?.field ?? ''}
          options={others.map((o) => ({ value: o.name, label: o.label, hint: o.name }))}
          emptyLabel="Always shown"
          onChange={(f) => update({ showWhen: f ? { field: f, equals: field.showWhen?.equals ?? '' } : undefined })}
        />
        {field.showWhen && (
          <TextProp label="equals" value={field.showWhen.equals} onCommit={(equals) => update({ showWhen: { field: field.showWhen!.field, equals } })} placeholder="REJECT" />
        )}
      </Stack>
    </Stack>
  );
}
