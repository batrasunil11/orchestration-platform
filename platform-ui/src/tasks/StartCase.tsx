import { useState } from 'react';
import { Alert, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { startProcess } from '../api/engine';
import { START_FORMS } from '../usecases/catalog';
import { SchemaForm } from '../forms/SchemaForm';

// Start a new case from any process that has a start form
export function StartCase() {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const form = START_FORMS[index];

  const submit = async (values: Record<string, unknown>) => {
    setBusy(true);
    try {
      const instance = await startProcess(form.processKey!, values);
      setMessage({ ok: true, text: `Started ${form.title.toLowerCase()} (case ${instance.id.slice(0, 8)}). Check the inbox.` });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ maxWidth: 720 }}>
      <Typography variant="h6">Start a case</Typography>
      <Tabs value={index} onChange={(_, v) => setIndex(v)}>
        {START_FORMS.map((f) => (
          <Tab key={f.key} label={f.title} />
        ))}
      </Tabs>
      {message && <Alert severity={message.ok ? 'success' : 'error'} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <SchemaForm key={form.key} form={form} submitLabel="Submit" busy={busy} onSubmit={submit} />
      </Paper>
    </Stack>
  );
}
