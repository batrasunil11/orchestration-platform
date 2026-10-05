// Type-to-search choice, single or multiple. Options come from a typed list, a case variable or a lookup
// (see options.ts). With "store the whole record" the field keeps the record the API returned
// ({ value, label, ...fields }) instead of the value alone, so later steps can read counterparty.lei.
import { useMemo, useState } from 'react';
import { Autocomplete, Chip, CircularProgress, TextField, Typography } from '@mui/material';
import type { FieldProps } from '@rjsf/utils';
import type { PlatformFormContext } from '../formContext';
import { useOptions, type Option, type SourceOptions } from './options';

type Stored = string | Record<string, unknown>;

const valueOf = (v: Stored | undefined | null): string | null => (v === undefined || v === null || v === '' ? null : typeof v === 'object' ? String((v as Record<string, unknown>).value ?? '') : String(v));

export function AutocompleteField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as SourceOptions & { multiple?: boolean; freeSolo?: boolean; storeRecord?: boolean };
  const multiple = schema.type === 'array' || options.multiple === true;
  const storeRecord = options.storeRecord === true;
  const itemSchema = (multiple ? (schema.items as Record<string, unknown> | undefined) : (schema as Record<string, unknown>)) ?? {};
  const [typed, setTyped] = useState('');

  const stored: Stored[] = useMemo(() => (multiple ? (Array.isArray(formData) ? (formData as Stored[]) : []) : formData === undefined || formData === null || formData === '' ? [] : [formData as Stored]), [formData, multiple]);
  const storedValues = stored.map(valueOf).filter((v): v is string => v !== null);
  const { options: all, loading, missing, info } = useOptions({ ...options, schema: itemSchema, scope: ctx?.scope ?? {}, typed, stored: storedValues, limit: 25 });

  const byValue = new Map(all.map((o) => [o.value, o]));
  const toOption = (s: Stored): Option => {
    const v = valueOf(s) ?? '';
    const known = byValue.get(v);
    if (known) return known;
    if (typeof s === 'object' && s !== null) return { value: v, label: String((s as Record<string, unknown>).label ?? v), record: s as Record<string, unknown> };
    return { value: v, label: v };
  };
  const out = (o: Option | string): Stored => (typeof o === 'string' ? o : storeRecord ? (o.record ?? { value: o.value, label: o.label }) : o.value);
  const label = typeof schema.title === 'string' ? schema.title : fieldPathId.$id;
  const locked = disabled || readonly;
  const waiting = missing.length > 0;

  return (
    <Autocomplete<Option, boolean, false, boolean>
      id={fieldPathId.$id}
      multiple={multiple}
      freeSolo={options.freeSolo}
      options={all}
      loading={loading}
      disabled={locked || waiting}
      readOnly={readonly}
      value={multiple ? stored.map(toOption) : stored.length ? toOption(stored[0]) : null}
      inputValue={typed}
      onInputChange={(_, v, reason) => {
        // Every keystroke re-renders the field (and reloads the options, so the selected option is a new object);
        // MUI answers with a "reset" to the selected label, which would wipe what is being typed. A reset while
        // the user is in the box is ignored; selecting, clearing and leaving the box set the text as usual.
        if (reason === 'reset' && document.activeElement?.id === fieldPathId.$id) return;
        if (reason !== 'reset' || !multiple) setTyped(v);
      }}
      filterOptions={options.source === 'lookup' && info && !info.parameters.length && info.kind === 'rest' ? (x) => x : undefined}
      isOptionEqualToValue={(o, v) => (typeof o === 'string' ? o : o.value) === (typeof v === 'string' ? v : v.value)}
      getOptionLabel={(o) => (typeof o === 'string' ? o : o.label)}
      renderOption={(props, o) => (
        <li {...props} key={o.value}>
          <span>{o.label}</span>
          {(o.hint || o.value !== o.label) && (
            <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              {o.hint ?? o.value}
            </Typography>
          )}
        </li>
      )}
      renderValue={multiple ? (selected, getTagProps) => (selected as Option[]).map((o, index) => <Chip {...getTagProps({ index })} key={o.value} label={o.label} size="small" />) : undefined}
      onChange={(_, v) => {
        if (multiple) onChange((v as (Option | string)[]).map(out), fieldPathId.path);
        else onChange(v === null ? undefined : out(v as Option | string), fieldPathId.path);
      }}
      onBlur={() => {
        // Free text: keep what was typed in a single-value control
        if (options.freeSolo && !multiple && typed && !byValue.has(typed) && typed !== storedValues[0]) onChange(typed, fieldPathId.path);
      }}
      size="small"
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          error={Boolean(rawErrors?.length)}
          helperText={rawErrors?.[0] ?? (waiting ? `Choose ${missing.map((m) => (options.params?.[m] ?? m).split('.')[0]).join(', ')} first` : undefined)}
          placeholder={options.source === 'lookup' ? 'Type to search…' : undefined}
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps.input,
              endAdornment: (
                <>
                  {loading ? <CircularProgress color="inherit" size={16} /> : null}
                  {(params.slotProps.input as { endAdornment?: React.ReactNode }).endAdornment}
                </>
              )
            }
          }}
        />
      )}
    />
  );
}
