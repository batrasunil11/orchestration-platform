// Small input building blocks for the properties panel. Text commits on blur or Enter so every
// keystroke does not become an undo step in the editor.
import { useEffect, useState, type ReactNode } from 'react';
import { Autocomplete, Box, Chip, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import { DURATION_UNITS, formatDuration, parseDuration, type DurationUnit } from './duration';

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Stack spacing={1.5}>
      {title && <Typography variant="subtitle2">{title}</Typography>}
      {children}
    </Stack>
  );
}

interface TextPropProps {
  label: string;
  value: string | undefined | null;
  onCommit: (value: string) => void;
  helper?: string;
  placeholder?: string;
  multiline?: boolean;
  mono?: boolean;
  error?: boolean;
}

export function TextProp({ label, value, onCommit, helper, placeholder, multiline, mono, error }: TextPropProps) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  const commit = () => {
    if (text !== (value ?? '')) onCommit(text);
  };
  return (
    <TextField
      size="small"
      fullWidth
      label={label}
      value={text}
      placeholder={placeholder}
      helperText={helper}
      error={error}
      multiline={multiline}
      minRows={multiline ? 2 : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !multiline) (e.target as HTMLElement).blur();
      }}
      slotProps={{ input: { sx: mono ? { fontFamily: 'monospace', fontSize: 13 } : undefined } }}
    />
  );
}

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

interface SelectPropProps {
  label: string;
  value: string | undefined | null;
  options: Option[];
  onChange: (value: string) => void;
  helper?: string;
  emptyLabel?: string;
  error?: boolean;
}

/** Lists longer than this become a searchable box (type to filter by label or key) */
const SEARCHABLE_FROM = 8;

export function SelectProp({ label, value, options, onChange, helper, emptyLabel, error }: SelectPropProps) {
  const known = options.some((o) => o.value === value);
  const current = known ? (value as string) : '';
  if (options.length > SEARCHABLE_FROM) {
    const selected = options.find((o) => o.value === value) ?? null;
    return (
      <Autocomplete
        size="small"
        fullWidth
        autoHighlight
        options={options}
        value={selected}
        onChange={(_, o) => onChange(o?.value ?? '')}
        isOptionEqualToValue={(a, b) => a.value === b.value}
        getOptionLabel={(o) => o.label}
        filterOptions={(all, { inputValue }) => {
          const text = inputValue.trim().toLowerCase();
          if (!text || text === selected?.label.toLowerCase()) return all;
          return all.filter((o) => o.label.toLowerCase().includes(text) || o.value.toLowerCase().includes(text) || (o.hint ?? '').toLowerCase().includes(text));
        }}
        slotProps={{ listbox: { sx: { maxHeight: 360 } } }}
        renderOption={(props, o) => {
          const { key: _key, ...rest } = props as typeof props & { key?: string };
          return (
            <li {...rest} key={o.value}>
              <Box>
                {o.label}
                {o.hint && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {o.hint}
                  </Typography>
                )}
              </Box>
            </li>
          );
        }}
        renderInput={(params) => (
          <TextField {...params} label={label} error={error} placeholder={emptyLabel ?? 'Type to search…'} helperText={!known && value ? `Currently "${value}" (not in the list)` : helper} />
        )}
      />
    );
  }
  return (
    <TextField
      select
      size="small"
      fullWidth
      label={label}
      value={current}
      helperText={!known && value ? `Currently "${value}" (not in the list)` : helper}
      error={error}
      onChange={(e) => onChange(e.target.value)}
    >
      {(emptyLabel || !known) && (
        <MenuItem value="">
          <em>{emptyLabel ?? 'Choose…'}</em>
        </MenuItem>
      )}
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          <Box>
            {o.label}
            {o.hint && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {o.hint}
              </Typography>
            )}
          </Box>
        </MenuItem>
      ))}
    </TextField>
  );
}

interface ChoicePropProps {
  label: string;
  value: string | undefined | null;
  options: string[];
  optionLabel?: (value: string) => string;
  onCommit: (value: string) => void;
  helper?: string;
  error?: boolean;
}

/** A drop-down that also accepts free text (for example an expression) */
export function ChoiceProp({ label, value, options, optionLabel, onCommit, helper, error }: ChoicePropProps) {
  const [input, setInput] = useState(value ?? '');
  useEffect(() => setInput(value ?? ''), [value]);
  const commit = (next: string | null) => {
    const v = next ?? '';
    if (v !== (value ?? '')) onCommit(v);
  };
  return (
    <Autocomplete
      freeSolo
      size="small"
      options={options}
      getOptionLabel={(o) => (typeof o === 'string' ? (optionLabel?.(o) ?? o) : '')}
      value={value ?? ''}
      inputValue={input}
      onInputChange={(_, v) => setInput(v)}
      onChange={(_, v) => commit(typeof v === 'string' ? v : null)}
      onBlur={() => commit(input)}
      renderInput={(params) => <TextField {...params} label={label} helperText={helper} error={error} />}
    />
  );
}

export function SwitchProp({ label, checked, onChange, helper }: { label: string; checked: boolean; onChange: (v: boolean) => void; helper?: string }) {
  return (
    <Box>
      <FormControlLabel control={<Switch size="small" checked={checked} onChange={(e) => onChange(e.target.checked)} />} label={label} />
      {helper && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {helper}
        </Typography>
      )}
    </Box>
  );
}

interface DurationPropProps {
  label: string;
  value: string | undefined | null;
  onChange: (iso: string | null) => void;
  helper?: string;
}

/** "2 minutes" style input that stores an ISO duration; expressions are shown as text */
export function DurationProp({ label, value, onChange, helper }: DurationPropProps) {
  const parsed = parseDuration(value);
  const simple = !value || parsed !== null;
  const [amount, setAmount] = useState(parsed ? String(parsed.amount) : '');
  const [unit, setUnit] = useState<DurationUnit>(parsed?.unit ?? 'minutes');
  useEffect(() => {
    const p = parseDuration(value);
    setAmount(p ? String(p.amount) : '');
    if (p) setUnit(p.unit);
  }, [value]);

  if (!simple) {
    return <TextProp label={label} value={value} onCommit={(v) => onChange(v || null)} helper="An expression; clear it to enter a simple duration." mono />;
  }
  const commit = (nextAmount: string, nextUnit: DurationUnit) => {
    const n = Number(nextAmount);
    const iso = nextAmount.trim() && Number.isFinite(n) && n > 0 ? formatDuration({ amount: n, unit: nextUnit }) : null;
    if (iso !== (value || null)) onChange(iso);
  };
  return (
    <Box>
      <Stack direction="row" spacing={1}>
        <TextField
          size="small"
          label={label}
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onBlur={() => commit(amount, unit)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLElement).blur();
          }}
          sx={{ flex: 1 }}
          slotProps={{ htmlInput: { min: 0 } }}
        />
        <TextField
          select
          size="small"
          value={unit}
          onChange={(e) => {
            const u = e.target.value as DurationUnit;
            setUnit(u);
            commit(amount, u);
          }}
          sx={{ width: 120 }}
        >
          {DURATION_UNITS.map((u) => (
            <MenuItem key={u} value={u}>
              {u}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {helper && (
        <Typography variant="caption" color="text.secondary">
          {helper}
        </Typography>
      )}
    </Box>
  );
}

export function VariableChips({ title, names }: { title: string; names: string[] }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
        {title}
      </Typography>
      {names.length === 0 ? (
        <Typography variant="caption">none</Typography>
      ) : (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {names.map((n) => (
            <Chip key={n} size="small" variant="outlined" label={n} sx={{ fontFamily: 'monospace', fontSize: 12 }} />
          ))}
        </Stack>
      )}
    </Box>
  );
}
