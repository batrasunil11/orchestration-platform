// The start form of a process, by process key: finds the form its start event names, shows it, starts
// the case as the client's user. What a "New request" button opens.
import { useState } from 'react';
import { Alert, CircularProgress } from '@mui/material';
import type { FormDefinition, ProcessInstance } from '@orchestration/client';
import type { FormEventHandler } from './events';
import { FormView } from './FormView';
import { useForm, useStartForms } from './hooks';
import { useClient, usePlatform } from './provider';

export interface StartFormProps {
  processKey: string;
  /** Values the form starts from (prefilled fields) */
  values?: Record<string, unknown>;
  onStarted?: (result: { processInstanceId: string; instance: ProcessInstance; values: Record<string, unknown> }) => void;
  onError?: (error: Error) => void;
  onEvent?: FormEventHandler;
  submitLabel?: string;
  /** Bundled forms to fall back on when the start form was never published */
  fallbackForms?: FormDefinition[];
  /** Shown when the process has no start form: a form of the application's own */
  fallbackForm?: FormDefinition;
}

/** A minimal form for a process whose start form does not exist in the platform */
export const genericStartForm = (processKey: string, title?: string | null): FormDefinition => ({
  key: `start-${processKey}`,
  title: title ?? processKey,
  processKey,
  context: [],
  schema: { type: 'object', properties: { subject: { type: 'string', title: 'Subject (client, trade or reference)' }, note: { type: 'string', title: 'Note' } } },
  uiSchema: { note: { 'ui:widget': 'textarea' } }
});

export function StartForm({ processKey, values, onStarted, onError, onEvent, submitLabel = 'Submit', fallbackForms, fallbackForm }: StartFormProps) {
  const client = useClient();
  const { onEvent: providerEvent } = usePlatform();
  const { startForms, error } = useStartForms();
  const start = startForms.find((s) => s.processKey === processKey);
  const form = useForm(start?.formKey, { fallback: fallbackForms });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (submitted: Record<string, unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      const instance = await client.cases.start(processKey, submitted);
      const event = { type: 'started' as const, formKey: start?.formKey ?? '', processInstanceId: instance.id, values: submitted };
      onEvent?.(event);
      providerEvent?.(event);
      onStarted?.({ processInstanceId: instance.id, instance, values: submitted });
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      setProblem(err.message);
      onError?.(err);
      const event = { type: 'error' as const, formKey: start?.formKey ?? '', values: submitted, payload: err };
      onEvent?.(event);
      providerEvent?.(event);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!startForms.length && !fallbackForm) return <CircularProgress size={24} sx={{ m: 2 }} />;
  // The engine knows the process but not its form (never published): a generic form still starts the case
  const definition: FormDefinition | null | undefined = start ? (form === null ? (fallbackForm ?? genericStartForm(processKey, start.processName)) : form) : (fallbackForm ?? null);
  if (definition === undefined) return <CircularProgress size={24} sx={{ m: 2 }} />;
  if (definition === null) return <Alert severity="warning">The process “{processKey}” is not deployed, or has no start form.</Alert>;

  return (
    <>
      {problem && <Alert severity="error" sx={{ mb: 2 }}>{problem}</Alert>}
      <FormView form={{ ...definition, processKey }} caseData={values} submitLabel={submitLabel} busy={busy} onSubmit={submit} onEvent={onEvent} />
    </>
  );
}
