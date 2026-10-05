// Settings of one form cell, in business language: general settings, validation, and for display
// cells their content. Rules live in the designer's Rules tab (see designer/PropertiesPane.tsx).
import { useEffect, useState } from 'react';
import { Autocomplete, Chip, Stack, TextField, Typography } from '@mui/material';
import { SelectProp, SwitchProp, TextProp } from '../modeler/properties/fields';
import { COLUMN_TYPES, DEFAULT_COLUMNS, FIELD_TYPES, fieldNameFrom, isDataField, isDataType, isValidFieldName, type ColumnSpec, type ColumnType, type FieldSpec, type FieldType } from './fieldModel';
import { GRID, usePlatform } from '@orchestration/forms';
import type { VariableOption } from './designer/RuleEditor';
import { SourceSettings } from './designer/SourceSettings';
import { ActionSettings, LinkSettings } from './designer/ActionSettings';
import { evaluateFeel } from '@orchestration/forms';

interface FieldEditorProps {
  field: FieldSpec;
  /** Variables the field can show or bind to */
  variables: VariableOption[];
  onChange: (field: FieldSpec) => void;
  /** Which part to show */
  part: 'general' | 'validation';
  /** Sample values, to try a calculated field's expression */
  scope?: Record<string, unknown>;
  /** Names of the form's data fields (action buttons write into them) */
  fieldNames?: string[];
}

/** Options as text: VALUE | Label, plus a third part for decision buttons (colour) and trees (parent value) */
const optionsText = (field: FieldSpec) =>
  (field.options ?? [])
    .map((o) => {
      const extra = field.type === 'decision' ? o.colour : field.type === 'tree' ? o.parent : undefined;
      if (extra) return `${o.value} | ${o.label} | ${extra}`;
      return o.value === o.label ? o.value : `${o.value} | ${o.label}`;
    })
    .join('\n');

/**
 * One option per line. A line holding several "VALUE | Label" items separated by commas
 * (`A | Alpha, B | Beta`) is split into one option each; a piece without a "|" belongs to the label before it.
 */
const optionLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const pieces = line.split(',');
      if (pieces.filter((p) => p.includes('|')).length < 2) return [line];
      const items: string[] = [];
      for (const piece of pieces) {
        if (piece.includes('|') || items.length === 0) items.push(piece.trim());
        else items[items.length - 1] += `,${piece}`;
      }
      return items;
    });

const parseOptions = (text: string, type: FieldType) =>
  optionLines(text).map((line) => {
    const [value, label, extra] = line.split('|').map((s) => s.trim());
    const option: FieldSpec['options'] extends (infer O)[] | undefined ? O : never = { value, label: label || value };
    if (extra && type === 'decision') option.colour = extra;
    if (extra && type === 'tree') option.parent = extra;
    return option;
  });

/**
 * The options box keeps what is being typed as it is. The text is only turned into options (and back) when
 * the options change from outside, so spaces, a trailing "|" and new empty lines are not eaten while typing.
 */
function OptionsField({ field, onChange, helperText }: { field: FieldSpec; onChange: (options: NonNullable<FieldSpec['options']>) => void; helperText: string }) {
  const external = optionsText(field);
  const [draft, setDraft] = useState(external);
  useEffect(() => {
    const own = optionsText({ ...field, options: parseOptions(draft, field.type) });
    if (own !== external) setDraft(external);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compare only when the field's options change from outside
  }, [external, field.id, field.type]);
  return (
    <TextField
      size="small"
      label="Options, one per line"
      multiline
      minRows={3}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseOptions(e.target.value, field.type));
      }}
      onBlur={() => setDraft(optionsText({ ...field, options: parseOptions(draft, field.type) }))}
      helperText={helperText}
      slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
    />
  );
}

/**
 * Why `counterparty.internalRating` shows nothing: the record is not picked yet, or the data source behind it does
 * not carry that field (picking "Counterparties" instead of "CRM clients" is the classic).
 */
function missingPathHint(expression: string, scope: Record<string, unknown>): string | undefined {
  for (const m of expression.matchAll(/\b([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g)) {
    const [, root, property] = m;
    if (!(root in scope)) continue;
    const record = scope[root];
    if (record === null || record === undefined) return `Nothing yet: ${root} is empty until a value is picked (Test mode, or the Sample data panel).`;
    if (typeof record === 'object' && !(property in (record as Record<string, unknown>))) {
      const have = Object.keys(record as Record<string, unknown>).join(', ');
      return `${root} has no "${property}". It carries: ${have}. Check the data source of ${root} (the CRM clients source carries internalRating, sector, currentExposure).`;
    }
  }
  return undefined;
}

/** Columns as text: name | Label | type | options  (type: text, number, amount, date, yesNo, choice, lookup:NAME; options A=Label; B) */
export const columnsText = (columns: ColumnSpec[] | undefined) =>
  (columns ?? DEFAULT_COLUMNS)
    .map((c) => {
      const type = c.type === 'choice' && c.lookup ? `lookup:${c.lookup}` : c.type;
      const options = c.type === 'choice' && c.options?.length ? ` | ${c.options.map((o) => (o.value === o.label ? o.value : `${o.value}=${o.label}`)).join('; ')}` : '';
      return `${c.name} | ${c.label}${type !== 'text' || options ? ` | ${type}` : ''}${options}`;
    })
    .join('\n');

export const parseColumns = (text: string): ColumnSpec[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, label, rawType, rawOptions] = line.split('|').map((s) => s.trim());
      const column: ColumnSpec = { name: fieldNameFrom(name) || name, label: label || name, type: 'text' };
      const t = (rawType ?? '').trim();
      if (t.startsWith('lookup:')) {
        column.type = 'choice';
        column.lookup = t.slice('lookup:'.length).trim();
      } else if ((COLUMN_TYPES as string[]).includes(t)) column.type = t as ColumnType;
      else if (t === 'yesno' || t === 'boolean') column.type = 'yesNo';
      if (column.type === 'choice' && !column.lookup) {
        column.options = (rawOptions ?? '')
          .split(';')
          .map((o) => o.trim())
          .filter(Boolean)
          .map((o) => {
            const [value, optionLabel] = o.split('=').map((x) => x.trim());
            return { value, label: optionLabel || value };
          });
      }
      return column;
    });

const FORMATS = [
  { value: 'text', label: 'As is' },
  { value: 'amount', label: 'Amount (2 decimals, thousands)' },
  { value: 'percent', label: 'Percentage (12.5 → 12.5 %)' },
  { value: 'date', label: 'Date' },
  { value: 'dateTime', label: 'Date and time' },
  { value: 'yesNo', label: 'Yes / No' },
  { value: 'json', label: 'Structured (JSON)' }
];

const WIDTHS: { value: number; label: string }[] = [
  { value: 12, label: 'Full width (12)' },
  { value: 9, label: 'Three quarters (9)' },
  { value: 8, label: 'Two thirds (8)' },
  { value: 6, label: 'Half (6)' },
  { value: 4, label: 'One third (4)' },
  { value: 3, label: 'One quarter (3)' },
  { value: 2, label: 'One sixth (2)' }
];

export function WidthProp({ span, onChange }: { span: number; onChange: (span: number) => void }) {
  const options = WIDTHS.some((w) => w.value === span) ? WIDTHS : [...WIDTHS, { value: span, label: `${span} of ${GRID}` }].sort((a, b) => b.value - a.value);
  return <SelectProp label="Width" value={String(span)} options={options.map((w) => ({ value: String(w.value), label: w.label }))} onChange={(v) => onChange(Number(v))} helper="Of the row, on a large screen. Narrow screens stack the cells." />;
}

function VariablesProp({ label, value, variables, onChange, helper }: { label: string; value: string[]; variables: VariableOption[]; onChange: (names: string[]) => void; helper?: string }) {
  return (
    <Autocomplete
      multiple
      freeSolo
      size="small"
      options={variables.map((v) => v.name)}
      value={value}
      onChange={(_, v) => onChange(v.map((s) => s.trim()).filter(Boolean))}
      renderValue={(selected, getTagProps) => selected.map((option, index) => <Chip {...getTagProps({ index })} key={option} label={option} size="small" sx={{ fontFamily: 'monospace', fontSize: 12 }} />)}
      renderInput={(params) => <TextField {...params} label={label} helperText={helper} />}
    />
  );
}

export function VariableProp({ label, value, variables, onChange, helper }: { label: string; value: string; variables: VariableOption[]; onChange: (name: string) => void; helper?: string }) {
  return (
    <Autocomplete
      freeSolo
      size="small"
      options={variables}
      getOptionLabel={(o) => (typeof o === 'string' ? o : o.name)}
      value={value}
      onChange={(_, v) => onChange(typeof v === 'string' ? v : (v?.name ?? ''))}
      onInputChange={(_, v, reason) => reason === 'input' && onChange(v)}
      renderOption={(props, o) => (
        <li {...props} key={o.name}>
          <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{o.name}</span>
          {o.hint && (
            <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              {o.hint}
            </Typography>
          )}
        </li>
      )}
      renderInput={(params) => <TextField {...params} label={label} helperText={helper} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, style: { fontFamily: 'monospace', fontSize: 13 } } }} />}
    />
  );
}

export function FieldEditor({ field, variables, onChange, part, scope = {}, fieldNames }: FieldEditorProps) {
  const update = (changes: Partial<FieldSpec>) => onChange({ ...field, ...changes });
  const hasOptions = field.type === 'decision' || (['select', 'multiselect', 'autocomplete', 'tree'].includes(field.type) && (field.source ?? 'options') === 'options');

  if (!isDataField(field)) {
    if (part === 'validation') {
      return (
        <Typography variant="body2" color="text.secondary">
          A display block has nothing to validate.
        </Typography>
      );
    }
    return (
      <Stack spacing={1.5}>
        {field.type === 'textBlock' && <TextProp label="Text" value={field.text} onCommit={(text) => update({ text })} multiline helper="Markdown: **bold**, *italic*, - lists, [links](url). {{variable}} shows a case value." />}
        {field.type === 'callout' && (
          <>
            <TextProp label="Title" value={field.label} onCommit={(label) => update({ label })} helper="Optional." />
            <TextProp label="Text" value={field.text} onCommit={(text) => update({ text })} multiline helper="Markdown; {{variable}} shows a case value." />
            <SelectProp
              label="Kind"
              value={field.severity ?? 'info'}
              options={[
                { value: 'info', label: 'Information' },
                { value: 'success', label: 'All good' },
                { value: 'warning', label: 'Warning' },
                { value: 'error', label: 'Error' }
              ]}
              onChange={(severity) => update({ severity: severity as FieldSpec['severity'] })}
            />
          </>
        )}
        {field.type === 'caseDetails' && (
          <>
            <TextProp label="Title" value={field.label} onCommit={(label) => update({ label })} helper='Leave empty for "Case details".' />
            <VariablesProp label="Variables shown" value={field.variables ?? []} variables={variables} onChange={(names) => update({ variables: names })} helper="Pick from the list or type a name and press Enter." />
          </>
        )}
        {field.type === 'link' && <LinkSettings field={field} onChange={update} />}
        {field.type === 'actionButton' && <ActionSettings field={field} variables={variables} fieldNames={fieldNames ?? []} onChange={update} />}
        {field.type === 'display' && (
          <>
            <VariableProp label="Variable" value={field.variable ?? ''} variables={variables} onChange={(variable) => update({ variable })} helper="The case value shown." />
            <TextProp label="Label" value={field.label} onCommit={(label) => update({ label })} helper="Leave empty to derive it from the variable name." />
            <SelectProp label="Format" value={field.format ?? 'text'} options={FORMATS} onChange={(format) => update({ format: format as FieldSpec['format'] })} />
          </>
        )}
        <WidthProp span={field.span} onChange={(span) => update({ span })} />
      </Stack>
    );
  }

  if (part === 'validation') {
    return (
      <Stack spacing={1.5}>
        {(field.type === 'number' || field.type === 'amount' || field.type === 'percent') && (
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="Minimum" type="number" value={field.min ?? ''} onChange={(e) => update({ min: e.target.value === '' ? undefined : Number(e.target.value) })} />
            <TextField size="small" label="Maximum" type="number" value={field.max ?? ''} onChange={(e) => update({ max: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Stack>
        )}
        {(field.type === 'table' || field.type === 'dataGrid' || field.type === 'group') && (
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="Min rows" type="number" value={field.minRows ?? ''} onChange={(e) => update({ minRows: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} />
            <TextField size="small" label="Max rows" type="number" value={field.maxRows ?? ''} onChange={(e) => update({ maxRows: e.target.value === '' ? undefined : Math.max(1, Number(e.target.value)) })} />
          </Stack>
        )}
        {(field.type === 'text' || field.type === 'longText') && (
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="Min length" type="number" value={field.minLength ?? ''} onChange={(e) => update({ minLength: e.target.value === '' ? undefined : Number(e.target.value) })} />
            <TextField size="small" label="Max length" type="number" value={field.maxLength ?? ''} onChange={(e) => update({ maxLength: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Stack>
        )}
        {field.type === 'text' && (
          <TextProp label="Must match pattern (optional)" value={field.pattern} mono onCommit={(pattern) => update({ pattern: pattern || undefined })} helper="A regular expression, for example ^[A-Z0-9]{20}$ for an LEI." />
        )}
        {!['number', 'amount', 'percent', 'text', 'longText', 'table', 'dataGrid', 'group'].includes(field.type) && (
          <Typography variant="body2" color="text.secondary">
            Whether the field is required is set under Rules. This type has no further checks.
          </Typography>
        )}
      </Stack>
    );
  }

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
      <VariableProp
        label="Field name"
        value={field.name}
        variables={variables.filter((v) => isValidFieldName(v.name) && !v.hint?.startsWith('field of this form'))}
        onChange={(name) => isValidFieldName(name) && update({ name })}
        helper={(() => {
          const own = variables.find((v) => v.name === field.name && v.hint?.startsWith('field of this form'));
          const known = own?.elsewhere ?? variables.find((v) => v.name === field.name && !v.hint?.startsWith('field of this form') && v.existing)?.hint;
          if (known) return `Existing case variable (${known}): the field starts with its value and writes it back.`;
          return 'New case variable, created when this form is submitted. Pick an existing one to show and edit its value.';
        })()}
      />
      <SelectProp
        label="Type"
        value={field.type}
        options={FIELD_TYPES.filter((t) => isDataType(t.value)).map((t) => ({ value: t.value, label: t.label, hint: t.description }))}
        onChange={(type) => update({ type: type as FieldType, options: hasOptions || ['select', 'multiselect', 'autocomplete', 'tree', 'decision'].includes(type) ? (field.options ?? [{ value: 'OPTION_A', label: 'Option A' }, { value: 'OPTION_B', label: 'Option B' }]) : field.options })}
      />
      <WidthProp span={field.span} onChange={(span) => update({ span })} />
      {(field.type === 'select' || field.type === 'multiselect') && <SourceSettings field={field} variables={variables} onChange={update} />}
      {field.type === 'tree' && (
        <>
          <SourceSettings field={field} variables={variables} onChange={update} hierarchical labels={{ source: 'Hierarchy comes from', variable: 'Variable holding the hierarchy' }} />
          <SwitchProp label="Several values (tick boxes)" checked={Boolean(field.multiple)} onChange={(multiple) => update({ multiple: multiple || undefined, defaultValue: undefined })} />
          <SwitchProp label="Start with every branch open" checked={field.expandAll !== false} onChange={(open) => update({ expandAll: open ? undefined : false })} />
        </>
      )}
      {field.type === 'autocomplete' && (
        <>
          <SourceSettings field={field} variables={variables} onChange={update} />
          <SwitchProp label="Several values" checked={Boolean(field.multiple)} onChange={(multiple) => update({ multiple: multiple || undefined, defaultValue: undefined, defaultValues: undefined })} />
          <SwitchProp label="Free text allowed" checked={Boolean(field.freeSolo)} onChange={(freeSolo) => update({ freeSolo: freeSolo || undefined })} helper="Anything typed is accepted, not only the options." />
          {(field.source === 'lookup' || field.source === 'variable') && (
            <SwitchProp
              label="Store the whole record"
              checked={Boolean(field.storeRecord)}
              onChange={(storeRecord) => update({ storeRecord: storeRecord || undefined, defaultValue: undefined, defaultValues: undefined })}
              helper={`The case variable becomes { value, label, ...every field the source returned }; rules and later steps read ${field.name}.value, ${field.name}.country, …`}
            />
          )}
        </>
      )}
      {hasOptions && (
        <OptionsField
          field={field}
          onChange={(options) => update({ options })}
          helperText={field.type === 'decision' ? 'VALUE | Label | colour — colour: primary, success, error, warning, info; e.g. REJECT | Reject | error' : field.type === 'tree' ? 'VALUE | Label | PARENT_VALUE — the third part nests the option under another' : 'One option per line (press Enter for the next). Write VALUE | Label to store one thing and show another, e.g. REJECT | Reject the request'}
        />
      )}
      {field.type === 'select' && (
        <SelectProp
          label="Shown as"
          value={field.buttons && (field.source ?? 'options') === 'options' ? 'buttons' : field.radio ? 'radio' : 'dropdown'}
          options={[
            { value: 'dropdown', label: 'Drop-down' },
            { value: 'radio', label: 'Radio buttons' },
            ...((field.source ?? 'options') === 'options' ? [{ value: 'buttons', label: 'A row of buttons' }] : [])
          ]}
          onChange={(v) => update({ radio: v === 'radio' || undefined, buttons: v === 'buttons' || undefined })}
        />
      )}
      {field.type === 'boolean' && (
        <SelectProp
          label="Shown as"
          value={field.switch ? 'switch' : 'checkbox'}
          options={[
            { value: 'checkbox', label: 'Tick box' },
            { value: 'switch', label: 'Switch' }
          ]}
          onChange={(v) => update({ switch: v === 'switch' || undefined })}
        />
      )}
      {field.type === 'number' && (
        <>
          <SwitchProp label="Shown as a slider" checked={Boolean(field.slider)} onChange={(slider) => update({ slider: slider || undefined })} helper={field.slider && (field.min === undefined || field.max === undefined) ? 'Set a minimum and a maximum under Validation.' : undefined} />
          {field.slider && <TextField size="small" label="Step" type="number" value={field.step ?? ''} onChange={(e) => update({ step: e.target.value === '' ? undefined : Number(e.target.value) })} sx={{ width: 140 }} />}
        </>
      )}
      {field.type === 'amount' && (
        <Stack direction="row" spacing={1}>
          <TextProp label="Currency" value={field.currency} onCommit={(currency) => update({ currency: currency || undefined })} helper="ISO code such as USD, or {{currency}} to show the case's currency." mono />
          <TextField size="small" label="Decimals" type="number" value={field.decimals ?? 2} onChange={(e) => update({ decimals: Math.max(0, Math.min(6, Number(e.target.value) || 0)) })} sx={{ width: 110 }} />
        </Stack>
      )}
      {field.type === 'fileUpload' && (
        <>
          <SwitchProp label="Several files" checked={Boolean(field.multiple)} onChange={(multiple) => update({ multiple: multiple || undefined })} />
          <TextProp label="Accepted types" value={field.accept} onCommit={(v) => update({ accept: v.trim() || undefined })} placeholder=".pdf,.xlsx,.docx" helper="Comma-separated extensions or types; empty accepts anything. Example: .pdf,.xlsx or application/pdf,image/*" />
          <TextField size="small" label="Largest file (MB)" type="number" value={field.maxSizeMb ?? 25} onChange={(e) => update({ maxSizeMb: Math.max(1, Math.min(50, Number(e.target.value) || 25)) })} sx={{ width: 160 }} helperText="The engine accepts up to 50 MB." />
        </>
      )}
      {field.type === 'appComponent' && <AppComponentSettings field={field} update={update} />}
      {field.type === 'percent' && <TextField size="small" label="Decimals" type="number" value={field.decimals ?? 2} onChange={(e) => update({ decimals: Math.max(0, Math.min(6, Number(e.target.value) || 0)) })} sx={{ width: 140 }} />}
      {field.type === 'calculated' && (
        <>
          <TextField
            size="small"
            fullWidth
            multiline
            minRows={2}
            label="Expression (FEEL)"
            defaultValue={field.expression ?? ''}
            onBlur={(e) => update({ expression: e.target.value.trim() || undefined })}
            helperText={(() => {
              if (!field.expression) return 'For example sum(allocations.amount), or exposureAmount * 0.08, or if riskRating = "HIGH" then "Senior" else "Analyst".';
              const r = evaluateFeel(field.expression, scope);
              if (r.error) return `Cannot read this: ${r.error}`;
              if (r.value === null || r.value === undefined) return missingPathHint(field.expression, scope) ?? 'With the sample values: nothing';
              return `With the sample values: ${JSON.stringify(r.value)}`;
            })()}
            error={Boolean(field.expression && evaluateFeel(field.expression, scope).error)}
            slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 12.5 } } }}
          />
          <Stack direction="row" spacing={1}>
            <SelectProp
              label="Result"
              value={field.resultType ?? 'number'}
              options={[
                { value: 'number', label: 'Number' },
                { value: 'text', label: 'Text' },
                { value: 'yesNo', label: 'Yes / no' }
              ]}
              onChange={(resultType) => update({ resultType: resultType as FieldSpec['resultType'] })}
            />
            <SelectProp label="Format" value={field.format ?? 'text'} options={FORMATS} onChange={(format) => update({ format: format as FieldSpec['format'] })} />
          </Stack>
        </>
      )}
      {(field.type === 'table' || field.type === 'dataGrid' || field.type === 'group') && (
        <>
          <TextField
            size="small"
            label={field.type === 'group' ? 'Fields of each item, one per line' : 'Columns, one per line'}
            multiline
            minRows={3}
            defaultValue={columnsText(field.columns)}
            onBlur={(e) => update({ columns: parseColumns(e.target.value) })}
            helperText="name | Label | type | options — type: text, number, amount, date, yesNo, choice (options A=Label; B) or lookup:countries"
            slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 13 } } }}
          />
          {(field.type === 'table' || field.type === 'dataGrid') && (field.columns ?? DEFAULT_COLUMNS).some((c) => c.type === 'number' || c.type === 'amount') && (
            <Autocomplete
              multiple
              size="small"
              options={(field.columns ?? DEFAULT_COLUMNS).filter((c) => c.type === 'number' || c.type === 'amount').map((c) => c.name)}
              value={(field.totals ?? []).filter((t) => (field.columns ?? DEFAULT_COLUMNS).some((c) => c.name === t))}
              onChange={(_, totals) => update({ totals: totals.length ? totals : undefined })}
              renderInput={(params) => <TextField {...params} label="Totals under the table" helperText="Number columns summed in a last row." />}
            />
          )}
          {field.type === 'group' && <TextProp label="What one item is called" value={field.itemLabel} onCommit={(itemLabel) => update({ itemLabel: itemLabel || undefined })} helper='For example "Beneficial owner": the button says "Add beneficial owner".' />}
        </>
      )}
      {field.type === 'longText' && <TextField size="small" label="Rows" type="number" value={field.rows ?? 3} onChange={(e) => update({ rows: Math.max(1, Number(e.target.value) || 3) })} sx={{ width: 120 }} />}
      {field.type === 'table' || field.type === 'dataGrid' || field.type === 'group' || field.type === 'calculated' || field.type === 'decision' || field.type === 'fileUpload' || field.type === 'appComponent' ? null : field.type !== 'multiselect' && !((field.type === 'autocomplete' || field.type === 'tree') && field.multiple) ? (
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
      <TextProp label="Help text" value={field.help} onCommit={(help) => update({ help: help || undefined })} helper="Shown under the field." />
      {(field.type === 'text' || field.type === 'longText' || field.type === 'number' || field.type === 'amount' || field.type === 'percent') && (
        <TextProp label="Placeholder" value={field.placeholder} onCommit={(placeholder) => update({ placeholder: placeholder || undefined })} />
      )}
    </Stack>
  );
}

/** Which component of the application, with its settings; the names come from what the application registered */
function AppComponentSettings({ field, update }: { field: FieldSpec; update: (patch: Partial<FieldSpec>) => void }) {
  const { components } = usePlatform();
  const names = Object.keys(components).sort();
  const lines = Object.entries(field.componentProps ?? {})
    .map(([k, v]) => `${k} = ${v}`)
    .join('\n');
  return (
    <>
      <Autocomplete
        freeSolo
        size="small"
        options={names}
        value={field.component ?? ''}
        onChange={(_, v) => update({ component: (v ?? '').trim() || undefined })}
        onInputChange={(_, v, reason) => reason === 'input' && update({ component: v.trim() || undefined })}
        renderInput={(params) => <TextField {...params} label="Component" helperText={names.length ? `Registered here: ${names.join(', ')}. Another name is fine when the application that embeds the form provides it.` : 'The name the application registers the component under.'} />}
      />
      <TextField
        size="small"
        fullWidth
        multiline
        minRows={2}
        label="Settings for the component"
        defaultValue={lines}
        key={field.id}
        onBlur={(e) => {
          const props: Record<string, string> = {};
          e.target.value.split(/\r?\n/).forEach((line) => {
            const at = line.indexOf('=');
            if (at > 0) props[line.slice(0, at).trim()] = line.slice(at + 1).trim();
          });
          update({ componentProps: Object.keys(props).length ? props : undefined });
        }}
        helperText="One per line, name = value. The application reads them as text."
      />
      <SwitchProp label="Holds a value" checked={Boolean(field.holdsValue)} onChange={(holdsValue) => update({ holdsValue: holdsValue || undefined })} helper="On: what the component sets is saved in this field, like any other control. Off: it only shows things." />
      <TextField size="small" label="Height (px)" type="number" value={field.height ?? ''} onChange={(e) => update({ height: e.target.value === '' ? undefined : Math.max(40, Number(e.target.value) || 0) })} sx={{ width: 140 }} />
    </>
  );
}
