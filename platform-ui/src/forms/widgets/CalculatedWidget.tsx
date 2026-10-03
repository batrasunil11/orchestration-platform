// A value worked out from other fields (FEEL). The renderer computes it on every change (see
// calculations.ts); this control only shows the result, formatted.
import { Box, Typography } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';
import { formatValue } from '../display';
import type { DisplayFormat } from '../layout';
import type { PlatformFormContext } from '../formContext';
import { evaluateFeel } from '../rules';

export function CalculatedWidget({ id, label, value, options, registry, required }: WidgetProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const expression = typeof options?.expression === 'string' ? options.expression : '';
  const format = (typeof options?.format === 'string' ? options.format : 'text') as DisplayFormat;
  const problem = ctx?.designer && expression ? evaluateFeel(expression, ctx.scope).error : undefined;
  return (
    <Box id={id} data-testid={`calculated-${id}`}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {label}
        {required && ' *'}
      </Typography>
      <Typography variant="body1" sx={{ minHeight: 24, fontVariantNumeric: 'tabular-nums' }}>
        {formatValue(value, format)}
      </Typography>
      {ctx?.designer && (
        <Typography variant="caption" color={problem ? 'error' : 'text.secondary'} sx={{ fontFamily: 'monospace' }}>
          {problem ? `cannot read: ${problem}` : `= ${expression || '(no expression yet)'}`}
        </Typography>
      )}
    </Box>
  );
}
