import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import { completeTask, listTasks, startProcess, type EngineTask } from '../api/engine';

const GROUPS = ['DIRECTOR', 'MANAGING_DIRECTOR', 'CREDIT_COMMITTEE'];
const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC'];

export function WorkQueue() {
  const [queues, setQueues] = useState<Record<string, EngineTask[]>>({});
  const [borrower, setBorrower] = useState('Acme Energy Corp');
  const [amount, setAmount] = useState('20000000');
  const [rating, setRating] = useState('A');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const results = await Promise.all(GROUPS.map((group) => listTasks(group)));
      setQueues(Object.fromEntries(GROUPS.map((group, i) => [group, results[i]])));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const submit = async () => {
    try {
      await startProcess('creditApproval', {
        borrower,
        exposureAmount: Number(amount),
        internalRating: rating
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const complete = async (taskId: string) => {
    await completeTask(taskId);
    await refresh();
  };

  return (
    <Stack spacing={2}>
      <Typography variant="h6">Submit a credit request</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField label="Borrower" value={borrower} onChange={(e) => setBorrower(e.target.value)} />
        <TextField
          label="Exposure amount"
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <TextField select label="Internal rating" value={rating} onChange={(e) => setRating(e.target.value)} sx={{ minWidth: 140 }}>
          {RATINGS.map((r) => (
            <MenuItem key={r} value={r}>
              {r}
            </MenuItem>
          ))}
        </TextField>
        <Button variant="contained" onClick={submit}>
          Submit
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}

      <Typography variant="h6">Approver queues</Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: 'flex-start' }}>
        {GROUPS.map((group) => (
          <Card key={group} variant="outlined" sx={{ flex: 1, width: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
                <Typography variant="subtitle1">{group.replace(/_/g, ' ')}</Typography>
                <Chip size="small" label={queues[group]?.length ?? 0} />
              </Stack>
              <Stack spacing={1}>
                {(queues[group] ?? []).map((task) => (
                  <Stack key={task.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Typography variant="body2" sx={{ flexGrow: 1 }}>
                      {task.name}
                      <br />
                      <Typography component="span" variant="caption" color="text.secondary">
                        {new Date(task.createTime).toLocaleString()}
                      </Typography>
                    </Typography>
                    <Button size="small" onClick={() => complete(task.id)}>
                      Approve
                    </Button>
                  </Stack>
                ))}
                {(queues[group] ?? []).length === 0 && (
                  <Typography variant="body2" color="text.secondary">
                    Nothing waiting
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Stack>
  );
}
