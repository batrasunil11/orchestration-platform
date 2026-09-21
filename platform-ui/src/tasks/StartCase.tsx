import { useState } from 'react';
import { Alert, Button, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { startProcess } from '../api/engine';
import { START_FORMS } from '../usecases/catalog';
import { SchemaForm } from '../forms/SchemaForm';

// A morning's worth of trades with a deliberate mix of outcomes for the demo matching system
const FEED_SAMPLE = [
  { counterparty: 'Global Bank plc', assetClass: 'IRS', notional: 50_000_000, currency: 'USD', hoursToCutoff: 6 },
  { counterparty: 'Meridian Securities', assetClass: 'CORPORATE_BOND', notional: 12_000_000, currency: 'EUR', hoursToCutoff: 5 },
  { counterparty: 'Zenith Capital', assetClass: 'FX_FORWARD', notional: 8_000_000, currency: 'GBP', hoursToCutoff: 4 },
  { counterparty: 'Atlas Capital Markets', assetClass: 'REPO', notional: 75_000_500, currency: 'USD', hoursToCutoff: 3 },
  { counterparty: 'Unknown Newco Ltd', assetClass: 'EQUITY', notional: 2_500_000, currency: 'CAD', hoursToCutoff: 1.5 },
  { counterparty: 'Harbor Asset Management', assetClass: 'CORPORATE_BOND', notional: 20_000_000, currency: 'USD', hoursToCutoff: 7 },
  { counterparty: 'Pinecrest Trading Co', assetClass: 'FX_SPOT', notional: 1_200_300, currency: 'JPY', hoursToCutoff: 2.5 },
  { counterparty: 'Northstar Funds', assetClass: 'IRS', notional: 30_000_000, currency: 'USD', hoursToCutoff: 8 }
];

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

  const simulateFeed = async () => {
    setBusy(true);
    const stamp = Date.now().toString(36).toUpperCase().slice(-5);
    let started = 0;
    try {
      for (const [i, trade] of FEED_SAMPLE.entries()) {
        await startProcess('settlementException', { tradeId: `T-${stamp}-${String(i + 1).padStart(3, '0')}`, ...trade });
        started++;
      }
      setMessage({ ok: true, text: `${started} trades received. Matched ones settled straight through; see the Dashboard and the ops inboxes for the breaks.` });
    } catch (e) {
      setMessage({ ok: false, text: `${started} trades started, then: ${e instanceof Error ? e.message : String(e)}` });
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
      {form.processKey === 'settlementException' && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" sx={{ flexGrow: 1 }}>
              In production trades arrive from the settlement feed (e.g. Kafka). For the demo, replay a sample of {FEED_SAMPLE.length} trades
              with a mix of clean matches and every kind of break.
            </Typography>
            <Button variant="outlined" onClick={simulateFeed} disabled={busy}>
              Replay trade feed
            </Button>
          </Stack>
        </Paper>
      )}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <SchemaForm key={form.key} form={form} submitLabel="Submit" busy={busy} onSubmit={submit} />
      </Paper>
    </Stack>
  );
}
