// Money and percentages: formatted while not being edited, plain while typing.
import { useEffect, useState } from 'react';
import { InputAdornment, TextField } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';
import type { PlatformFormContext } from '../formContext';
import { substitute } from '../display';

const formatNumber = (value: unknown, decimals: number) => (typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : value === undefined || value === null ? '' : String(value));

/** Reads what was typed: thousands separators and spaces are ignored, a comma may be a decimal point */
export function parseNumber(text: string): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  const normalised = /,\d{1,2}$/.test(t) && !t.includes('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[,\s]/g, '');
  const n = Number(normalised);
  return Number.isFinite(n) ? n : undefined;
}

function FormattedNumber({ id, label, value, required, disabled, readonly, onChange, rawErrors, placeholder, start, end, decimals, testId }: WidgetProps & { start?: string; end?: string; decimals: number; testId?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(formatNumber(value, decimals));
  useEffect(() => {
    if (!editing) setText(formatNumber(value, decimals));
  }, [value, decimals, editing]);
  return (
    <TextField
      id={id}
      label={label}
      required={required}
      value={text}
      placeholder={placeholder}
      disabled={disabled || readonly}
      error={Boolean(rawErrors?.length)}
      size="small"
      fullWidth
      onFocus={() => {
        setEditing(true);
        setText(typeof value === 'number' ? String(value) : '');
      }}
      onBlur={() => {
        setEditing(false);
        const n = parseNumber(text);
        onChange(n);
        setText(formatNumber(n, decimals));
      }}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseNumber(e.target.value));
      }}
      slotProps={{
        input: {
          startAdornment: start ? <InputAdornment position="start">{start}</InputAdornment> : undefined,
          endAdornment: end ? <InputAdornment position="end">{end}</InputAdornment> : undefined,
          sx: { '& input': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }
        },
        htmlInput: { inputMode: 'decimal', 'data-testid': testId }
      }}
    />
  );
}

/** Money. `currency` is an ISO code or {{variable}} for the case's own currency. */
export function AmountWidget(props: WidgetProps) {
  const ctx = props.registry.formContext as PlatformFormContext | undefined;
  const raw = typeof props.options?.currency === 'string' ? props.options.currency : '';
  const currency = raw.includes('{{') ? substitute(raw, ctx?.scope ?? {}).replace('—', '') : raw;
  const decimals = typeof props.options?.decimals === 'number' ? props.options.decimals : 2;
  return <FormattedNumber {...props} start={currency || undefined} decimals={decimals} testId={`amount-${props.id}`} />;
}

/** A percentage, stored as the number shown (12.5 for 12.5 %) */
export function PercentWidget(props: WidgetProps) {
  const decimals = typeof props.options?.decimals === 'number' ? props.options.decimals : 2;
  return <FormattedNumber {...props} end="%" decimals={decimals} testId={`percent-${props.id}`} />;
}
