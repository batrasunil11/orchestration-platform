// Decision buttons: Approve / Reject / Request more information as buttons that set the field and
// submit the form in one click. The option list says the value, the label and optionally a colour:
// REJECT | Reject | error.
import { Box, Button, FormHelperText, Stack, Typography } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';
import type { PlatformFormContext } from '../formContext';

type Colour = 'primary' | 'secondary' | 'success' | 'error' | 'warning' | 'info' | 'inherit';

export function DecisionButtonsWidget({ id, label, value, required, disabled, readonly, onChange, options, registry, rawErrors }: WidgetProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const enumOptions = (options.enumOptions ?? []) as { value: string; label: string }[];
  const colours = (options.colours ?? {}) as Record<string, Colour>;
  const locked = disabled || readonly;
  const name = id.replace(/^root_/, '');
  return (
    <Box id={id} data-testid={`decision-${id}`}>
      {label && (
        <Typography variant="body2" color={rawErrors?.length ? 'error' : 'text.secondary'} sx={{ mb: 0.75 }}>
          {label}
          {required && ' *'}
        </Typography>
      )}
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {enumOptions.map((o, i) => (
          <Button
            key={String(o.value)}
            variant={value === o.value || (value === undefined && i === 0) ? 'contained' : 'outlined'}
            color={colours[String(o.value)] ?? (i === 0 ? 'primary' : 'inherit')}
            disabled={locked || ctx?.designer !== undefined}
            onClick={() => {
              onChange(o.value);
              // In the inbox the click also submits; the designer only shows the buttons
              if (ctx?.decide) ctx.decide(name, o.value);
            }}
            sx={{ textTransform: 'none', minWidth: 120 }}
          >
            {o.label}
          </Button>
        ))}
      </Stack>
      {rawErrors?.length ? <FormHelperText error>{rawErrors[0]}</FormHelperText> : null}
      {ctx?.designer && (
        <Typography variant="caption" color="text.secondary">
          Each button sets {name} and submits the form.
        </Typography>
      )}
    </Box>
  );
}
