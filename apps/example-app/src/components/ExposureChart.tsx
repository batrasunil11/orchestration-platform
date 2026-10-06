// An app component that shows case data as a chart: the credit assessment review places it by name
// ("ExposureChart") on its Overview tab. Settings from the designer name the fields to read.
import { Box } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import type { AppComponent } from '@orchestration/forms';

const num = (values: Record<string, unknown>, field: string) => Number(values[field] ?? 0) || 0;

export const ExposureChart: AppComponent = ({ values, props }) => {
  const current = num(values, String(props.current ?? 'currentExposure'));
  const requested = num(values, String(props.requested ?? 'requestedAmount'));
  return (
    <Box data-testid="exposure-chart">
      <BarChart height={180} xAxis={[{ scaleType: 'band', data: ['Current', 'Requested', 'After'] }]} series={[{ data: [current, requested, current + requested] }]} hideLegend />
    </Box>
  );
};
