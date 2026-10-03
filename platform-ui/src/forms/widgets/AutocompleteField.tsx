// Type-to-search choice, single or multiple. Options come from a typed list (the schema's enum/oneOf),
// from a case variable (a list of texts, or of objects with value/label), or from a lookup served by
// the engine (searched as you type).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, Chip, CircularProgress, TextField, Typography } from '@mui/material';
import type { FieldProps } from '@rjsf/utils';
import { searchLookup, type LookupEntry } from '../../api/lookups';
import type { PlatformFormContext } from '../formContext';

interface Option {
  value: string;
  label: string;
  hint?: string;
}

function optionsFromSchema(schema: Record<string, unknown>): Option[] {
  if (Array.isArray(schema.enum)) return (schema.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) }));
  if (Array.isArray(schema.oneOf)) return (schema.oneOf as { const?: unknown; title?: string }[]).filter((o) => 'const' in o).map((o) => ({ value: String(o.const), label: String(o.title ?? o.const) }));
  return [];
}

function optionsFromVariable(value: unknown): Option[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): Option | null => {
      if (item === null || item === undefined) return null;
      if (typeof item !== 'object') return { value: String(item), label: String(item) };
      const o = item as Record<string, unknown>;
      const v = o.value ?? o.id ?? o.code ?? o.key;
      const l = o.label ?? o.name ?? o.title ?? v;
      return v === undefined ? null : { value: String(v), label: String(l), hint: typeof o.hint === 'string' ? o.hint : undefined };
    })
    .filter((o): o is Option => o !== null);
}

const fromEntry = (e: LookupEntry): Option => ({ value: e.value, label: e.label, hint: e.data && typeof e.data.country === 'string' ? String(e.data.country) : undefined });

export function AutocompleteField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as { source?: string; variable?: string; lookup?: string; multiple?: boolean; freeSolo?: boolean };
  const multiple = schema.type === 'array' || options.multiple === true;
  const source = options.source ?? 'options';
  const itemSchema = (multiple ? (schema.items as Record<string, unknown> | undefined) : (schema as Record<string, unknown>)) ?? {};
  const [typed, setTyped] = useState('');
  const [remote, setRemote] = useState<Option[]>([]);
  const [resolved, setResolved] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number | null>(null);

  const local: Option[] = useMemo(() => {
    if (source === 'variable') return optionsFromVariable(ctx?.scope[options.variable ?? '']);
    if (source === 'options') return optionsFromSchema(itemSchema);
    return [];
  }, [source, options.variable, ctx?.scope, itemSchema]);

  // Lookups: search as you type (debounced), and resolve stored values to labels once
  useEffect(() => {
    if (source !== 'lookup' || !options.lookup) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLoading(true);
      searchLookup(options.lookup!, { q: typed, limit: 25 })
        .then((entries) => setRemote(entries.map(fromEntry)))
        .finally(() => setLoading(false));
    }, typed ? 200 : 0);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [source, options.lookup, typed]);
  const stored = useMemo(() => (multiple ? (Array.isArray(formData) ? (formData as unknown[]).map(String) : []) : formData === undefined || formData === null || formData === '' ? [] : [String(formData)]), [formData, multiple]);
  useEffect(() => {
    if (source !== 'lookup' || !options.lookup) return;
    const missing = stored.filter((v) => !resolved.some((o) => o.value === v) && !remote.some((o) => o.value === v));
    if (!missing.length) return;
    searchLookup(options.lookup, { values: missing }).then((entries) => setResolved((r) => [...r, ...entries.map(fromEntry)]));
  }, [source, options.lookup, stored, resolved, remote]);

  const all = source === 'lookup' ? [...remote, ...resolved.filter((r) => !remote.some((o) => o.value === r.value))] : local;
  const byValue = new Map(all.map((o) => [o.value, o]));
  const toOption = (v: string): Option => byValue.get(v) ?? { value: v, label: v };
  const label = typeof schema.title === 'string' ? schema.title : fieldPathId.$id;
  const locked = disabled || readonly;

  return (
    <Autocomplete<Option, boolean, false, boolean>
      id={fieldPathId.$id}
      multiple={multiple}
      freeSolo={options.freeSolo}
      options={all}
      loading={loading}
      disabled={locked}
      readOnly={readonly}
      value={multiple ? stored.map(toOption) : stored.length ? toOption(stored[0]) : null}
      inputValue={typed}
      onInputChange={(_, v, reason) => (reason !== 'reset' || !multiple) && setTyped(v)}
      filterOptions={source === 'lookup' ? (x) => x : undefined}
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
        if (multiple) onChange((v as (Option | string)[]).map((o) => (typeof o === 'string' ? o : o.value)), fieldPathId.path);
        else onChange(v === null ? undefined : typeof v === 'string' ? v : (v as Option).value, fieldPathId.path);
      }}
      onBlur={() => {
        // Free text: keep what was typed in a single-value control
        if (options.freeSolo && !multiple && typed && !byValue.has(typed) && typed !== stored[0]) onChange(typed, fieldPathId.path);
      }}
      size="small"
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          error={Boolean(rawErrors?.length)}
          helperText={rawErrors?.[0]}
          placeholder={source === 'lookup' ? 'Type to search…' : undefined}
          slotProps={{
            ...params.slotProps,
            input: { ...params.slotProps.input, endAdornment: (<>{loading ? <CircularProgress color="inherit" size={16} /> : null}{(params.slotProps.input as { endAdornment?: React.ReactNode }).endAdornment}</>) }
          }}
        />
      )}
    />
  );
}
