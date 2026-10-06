// A page of the application's own, reached from a form's "Tell the application" button (openClient).
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useParams } from 'react-router';

export function ClientPage() {
  const { clientId = '' } = useParams();
  const navigate = useNavigate();
  return (
    <Stack spacing={2} sx={{ maxWidth: 800 }} data-testid="client-page">
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ alignSelf: 'flex-start' }}>
        Back
      </Button>
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6">Client {decodeURIComponent(clientId)}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          This page belongs to the application, not to the platform. A form&apos;s action button of kind &quot;Tell the application&quot; raised the event <code>openClient</code>; app.config.ts routed it here with the form&apos;s values.
        </Typography>
      </Paper>
      <Alert severity="info" variant="outlined">
        Put the client file, the CRM view or anything of your own here.
      </Alert>
    </Stack>
  );
}
