// A case by id, wherever the link came from (an email, another system): the detail on a full page.
import { useEffect, useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useParams } from 'react-router';
import { CaseDetail, useProcessSnapshot, useViewer } from '@orchestration/dashboard';

export function CasePage() {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const viewer = useViewer();
  const { snapshot, error, refresh, loading } = useProcessSnapshot(undefined, { every: 0, history: false });
  const row = snapshot?.rows.find((r) => r.id === caseId) ?? null;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <Stack spacing={2} sx={{ maxWidth: 1100 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(-1)} sx={{ alignSelf: 'flex-start' }}>
        Back
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      {row ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <CaseDetail row={row} viewer={viewer} people={snapshot?.people} onChanged={refresh} />
        </Paper>
      ) : (
        <Typography color="text.secondary">{loading || !waited ? 'Loading…' : `No case ${caseId.slice(0, 8)} in this project.`}</Typography>
      )}
    </Stack>
  );
}
