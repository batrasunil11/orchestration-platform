// Drop-down, radio buttons or tick boxes whose options come from a case variable or a lookup (a drop-down
// "from the API"). Typed-in options go through the ordinary schema widgets; this field exists for the
// dynamic sources, including dependent drop-downs that wait for another field.
import { Box, Checkbox, CircularProgress, FormControl, FormControlLabel, FormGroup, FormHelperText, InputLabel, MenuItem, Radio, RadioGroup, Select, Typography } from '@mui/material';
import type { FieldProps } from '@rjsf/utils';
import type { PlatformFormContext } from '../formContext';
import { useOptions, type Option, type SourceOptions } from './options';

export function ChoiceField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as SourceOptions & { variant?: 'dropdown' | 'radio' | 'checkboxes' };
  const multiple = schema.type === 'array';
  const variant = options.variant ?? (multiple ? 'checkboxes' : 'dropdown');
  const itemSchema = (multiple ? (schema.items as Record<string, unknown> | undefined) : (schema as Record<string, unknown>)) ?? {};
  const stored: string[] = multiple ? (Array.isArray(formData) ? (formData as unknown[]).map(String) : []) : formData === undefined || formData === null || formData === '' ? [] : [String(formData)];
  const { options: all, loading, missing } = useOptions({ ...options, schema: itemSchema, scope: ctx?.scope ?? {}, stored, all: true, limit: 500 });
  const label = typeof schema.title === 'string' ? schema.title : fieldPathId.$id;
  const locked = Boolean(disabled || readonly);
  const waiting = missing.length > 0;
  const help = rawErrors?.[0] ?? (waiting ? `Choose ${missing.map((m) => (options.params?.[m] ?? m).split('.')[0]).join(', ')} first` : undefined);
  const error = Boolean(rawErrors?.length);
  // A stored value the source no longer offers stays selectable, so nothing silently disappears
  const items: Option[] = [...all, ...stored.filter((v) => !all.some((o) => o.value === v)).map((v) => ({ value: v, label: v }))];

  if (variant === 'radio' && !multiple) {
    return (
      <FormControl component="fieldset" error={error} disabled={locked || waiting} id={fieldPathId.$id}>
        <Typography variant="body2" color={error ? 'error' : 'text.secondary'}>
          {label}
          {required && ' *'}
          {loading && <CircularProgress size={12} sx={{ ml: 1 }} />}
        </Typography>
        <RadioGroup value={stored[0] ?? ''} onChange={(e) => onChange(e.target.value || undefined, fieldPathId.path)}>
          {items.map((o) => (
            <FormControlLabel key={o.value} value={o.value} control={<Radio size="small" />} label={o.label} />
          ))}
        </RadioGroup>
        {help && <FormHelperText>{help}</FormHelperText>}
      </FormControl>
    );
  }
  if (variant === 'checkboxes' || multiple) {
    const toggle = (value: string, on: boolean) => {
      const next = on ? [...stored, value] : stored.filter((v) => v !== value);
      onChange(next.length ? next : undefined, fieldPathId.path);
    };
    return (
      <FormControl component="fieldset" error={error} disabled={locked || waiting} id={fieldPathId.$id}>
        <Typography variant="body2" color={error ? 'error' : 'text.secondary'}>
          {label}
          {required && ' *'}
          {loading && <CircularProgress size={12} sx={{ ml: 1 }} />}
        </Typography>
        <FormGroup>
          {items.map((o) => (
            <FormControlLabel key={o.value} control={<Checkbox size="small" checked={stored.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} />} label={o.label} />
          ))}
          {!items.length && !loading && (
            <Typography variant="caption" color="text.secondary">
              Nothing to choose from.
            </Typography>
          )}
        </FormGroup>
        {help && <FormHelperText>{help}</FormHelperText>}
      </FormControl>
    );
  }
  const labelId = `${fieldPathId.$id}-label`;
  return (
    <FormControl fullWidth size="small" error={error} disabled={locked || waiting} required={required}>
      <InputLabel id={labelId}>{label}</InputLabel>
      <Select
        labelId={labelId}
        id={fieldPathId.$id}
        label={label}
        value={stored[0] ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value, fieldPathId.path)}
        endAdornment={loading ? <CircularProgress size={14} sx={{ mr: 3 }} /> : undefined}
        inputProps={{ readOnly: readonly }}
      >
        <MenuItem value="">
          <em>—</em>
        </MenuItem>
        {items.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            <Box>
              {o.label}
              {o.hint && (
                <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                  {o.hint}
                </Typography>
              )}
            </Box>
          </MenuItem>
        ))}
      </Select>
      {help && <FormHelperText>{help}</FormHelperText>}
    </FormControl>
  );
}
