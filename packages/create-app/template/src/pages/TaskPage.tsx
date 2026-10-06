// One task on its own page: the platform's form for it, completed here.
import { Button, Paper, Stack } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useParams } from 'react-router';
import { TaskForm } from '@orchestration/forms';

export function TaskPage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  return (
    <Stack spacing={2} sx={{ maxWidth: 1100 }}>
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/')} sx={{ alignSelf: 'flex-start' }}>
        My work
      </Button>
      <Paper variant="outlined" sx={{ p: 3 }}>
        <TaskForm taskId={taskId} onCompleted={() => navigate('/')} />
      </Paper>
    </Stack>
  );
}
