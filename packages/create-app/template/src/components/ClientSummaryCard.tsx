// An app component: a form of the platform can place it by name ("ClientSummaryCard" in the designer's
// App component control). It reads the case data it needs and can tell the application things.
import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import type { AppComponent } from '@orchestration/forms';

const read = (values: Record<string, unknown>, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), values);

export const ClientSummaryCard: AppComponent = ({ values, props, emit }) => {
  const name = read(values, String(props.name ?? 'legalName'));
  const rating = read(values, String(props.rating ?? 'internalRating'));
  const sector = read(values, String(props.sector ?? 'sector'));
  return (
    <Card variant="outlined" data-testid="client-summary-card" sx={{ cursor: 'pointer' }} onClick={() => emit({ open: 'client', name })}>
      <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle1">{name ? String(name) : 'Client'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {sector ? String(sector) : 'Sector unknown'} · from this application
            </Typography>
          </Box>
          {rating !== undefined && rating !== null && rating !== '' && <Chip label={String(rating)} color="primary" variant="outlined" />}
        </Stack>
      </CardContent>
    </Card>
  );
};
