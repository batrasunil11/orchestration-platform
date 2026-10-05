// Components the platform registers with its forms, so the designer's "App component" control can be seen
// working here. An application embedding the forms registers its own under PlatformProvider; these two
// are examples of the two kinds: one only shows case data, one holds a value the form saves.
import { Box, Card, CardContent, Chip, Slider, Stack, Typography } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import type { AppComponent } from '@orchestration/forms';

const read = (values: Record<string, unknown>, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), values);
const money = (v: unknown) => (typeof v === 'number' ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '—');

/**
 * A client header: name, rating and sector read from the case. Settings: `name`, `rating`, `sector`,
 * `exposure` name the fields to read (defaults: legalName, internalRating, sector, currentExposure).
 */
export const ClientSummaryCard: AppComponent = ({ values, props, emit }) => {
  const name = read(values, String(props.name ?? 'legalName'));
  const rating = read(values, String(props.rating ?? 'internalRating'));
  const sector = read(values, String(props.sector ?? 'sector'));
  const exposure = read(values, String(props.exposure ?? 'currentExposure'));
  return (
    <Card variant="outlined" data-testid="client-summary-card" sx={{ cursor: 'pointer' }} onClick={() => emit({ open: 'client', name })}>
      <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle1">{name ? String(name) : 'Client'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {sector ? String(sector) : 'Sector unknown'} · exposure {money(exposure)}
            </Typography>
          </Box>
          {rating !== undefined && rating !== null && rating !== '' && <Chip label={String(rating)} color="primary" variant="outlined" />}
        </Stack>
      </CardContent>
    </Card>
  );
};

/**
 * Exposure before and after the request, as a chart; the slider sets a value the form saves when the
 * control "holds a value" (a stress factor, 1.0 = none). Settings: `current`, `requested` name the fields.
 */
export const ExposureChart: AppComponent = ({ value, onChange, values, props, readOnly }) => {
  const current = Number(read(values, String(props.current ?? 'currentExposure')) ?? 0) || 0;
  const requested = Number(read(values, String(props.requested ?? 'requestedAmount')) ?? 0) || 0;
  const factor = typeof value === 'number' ? value : 1;
  return (
    <Box data-testid="exposure-chart">
      <BarChart
        height={180}
        xAxis={[{ scaleType: 'band', data: ['Current', 'Requested', 'After'] }]}
        series={[
          {
            data: [current, requested, (current + requested) * factor],
            color: '#1565c0'
          }
        ]}
        hideLegend
      />
      {!readOnly && (
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', px: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            Stress factor {factor.toFixed(2)}
          </Typography>
          <Slider size="small" min={0.5} max={2} step={0.05} value={factor} onChange={(_, v) => onChange(v as number)} aria-label="Stress factor" />
        </Stack>
      )}
    </Box>
  );
};

export const APP_COMPONENTS = { ClientSummaryCard, ExposureChart };
