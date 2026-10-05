// Choice controls beyond the drop-down: a row of buttons, a switch
import { Box, FormControlLabel, FormHelperText, Switch, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';

/** One option from a list as a row of buttons (segmented control) */
export function ToggleButtonsWidget({ id, label, value, required, disabled, readonly, onChange, options, rawErrors }: WidgetProps) {
  const enumOptions = (options.enumOptions ?? []) as { value: unknown; label: string }[];
  return (
    <Box id={id}>
      {label && (
        <Typography variant="body2" color={rawErrors?.length ? 'error' : 'text.secondary'} sx={{ mb: 0.5 }}>
          {label}
          {required && ' *'}
        </Typography>
      )}
      <ToggleButtonGroup exclusive size="small" value={value ?? null} onChange={(_, v) => onChange(v === null ? undefined : v)} disabled={disabled || readonly} sx={{ flexWrap: 'wrap' }} aria-label={label}>
        {enumOptions.map((o) => (
          <ToggleButton key={String(o.value)} value={o.value as string} sx={{ textTransform: 'none', px: 2 }}>
            {o.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {rawErrors?.length ? <FormHelperText error>{rawErrors[0]}</FormHelperText> : null}
    </Box>
  );
}

/** Yes/no as a switch */
export function SwitchWidget({ id, label, value, required, disabled, readonly, onChange }: WidgetProps) {
  return (
    <FormControlLabel
      control={<Switch id={id} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} disabled={disabled || readonly} />}
      label={
        <>
          {label}
          {required && ' *'}
        </>
      }
    />
  );
}
