import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { START_FORMS, type FormDefinition } from '../usecases/catalog';
import { columnsOf } from '@orchestration/forms';
import { useForms } from '../forms/formsStore';
import { type StartForm } from '@orchestration/client';
import { client } from '../client';
import { demoOnly } from '../project/bundled';
import { FormView } from '@orchestration/forms';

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

interface StartOption {
  processKey: string;
  title: string;
  form: FormDefinition;
  /** The process's start form is not registered in the UI; the case starts with the fields below */
  unknownForm?: string;
}

/** A minimal form for processes whose start form the UI does not know yet */
const genericStart = (s: StartForm): FormDefinition => ({
  key: `start-${s.processKey}`,
  title: s.processName ?? s.processKey,
  processKey: s.processKey,
  context: [],
  schema: {
    type: 'object',
    properties: {
      subject: { type: 'string', title: 'Subject (client, trade or reference)' },
      note: { type: 'string', title: 'Note' }
    }
  },
  uiSchema: { note: { 'ui:widget': 'textarea' } }
});

export function StartCase() {
  const [starts, setStarts] = useState<StartForm[] | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const { byKey } = useForms();

  useEffect(() => {
    client.models.startForms()
      .then(setStarts)
      .catch(() => setStarts([]));
  }, []);

  // Deployed processes with a start form come first; the bundled demo forms cover an engine with nothing deployed
  const options = useMemo<StartOption[]>(() => {
    const deployed = (starts ?? []).map((s) => {
      const known = byKey(s.formKey);
      return known
        ? { processKey: s.processKey, title: known.title, form: { ...known, processKey: s.processKey } }
        : { processKey: s.processKey, title: s.processName ?? s.processKey, form: genericStart(s), unknownForm: s.formKey };
    });
    const missing = demoOnly(START_FORMS).filter((f) => !deployed.some((d) => d.processKey === f.processKey)).map((f) => ({ processKey: f.processKey!, title: f.title, form: f }));
    return [...deployed, ...missing].sort((a, b) => a.title.localeCompare(b.title));
  }, [starts, byKey]);

  const option = options[Math.min(index, Math.max(options.length - 1, 0))];

  const submit = async (values: Record<string, unknown>) => {
    if (!option) return;
    setBusy(true);
    try {
      const instance = await client.cases.start(option.processKey, values);
      setMessage({ ok: true, text: `Started ${option.title.toLowerCase()} (case ${instance.id.slice(0, 8)}). Check the inbox or the dashboard.` });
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
        await client.cases.start('settlementException', { tradeId: `T-${stamp}-${String(i + 1).padStart(3, '0')}`, ...trade });
        started++;
      }
      setMessage({ ok: true, text: `${started} trades received. Matched ones settled straight through; see the Dashboard and the ops inboxes for the breaks.` });
    } catch (e) {
      setMessage({ ok: false, text: `${started} trades started, then: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  if (!option) {
    return (
      <Typography color="text.secondary">{starts === null ? 'Loading…' : 'No process can be started yet. Deploy one with a start form.'}</Typography>
    );
  }

  return (
    <Stack spacing={2} sx={{ maxWidth: columnsOf(option.form.uiSchema) >= 3 ? 1200 : columnsOf(option.form.uiSchema) === 2 ? 960 : 720 }}>
      <Typography variant="h6">Start a case</Typography>
      <Tabs value={Math.min(index, options.length - 1)} onChange={(_, v) => setIndex(v)} variant="scrollable">
        {options.map((o) => (
          <Tab key={o.processKey} label={o.title} />
        ))}
      </Tabs>
      {message && <Alert severity={message.ok ? 'success' : 'error'} onClose={() => setMessage(null)}>{message.text}</Alert>}
      {option.unknownForm && (
        <Alert severity="info">
          This process asks for the form "{option.unknownForm}", which the platform does not have yet. Until it exists the case starts with the fields below.
        </Alert>
      )}
      {option.processKey === 'settlementException' && (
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
        <FormView key={option.processKey} form={option.form} submitLabel="Submit" busy={busy} onSubmit={submit} />
      </Paper>
    </Stack>
  );
}
