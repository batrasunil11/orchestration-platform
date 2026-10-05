// Renders one form: by definition, or by key (loaded through the client). The building block the task
// and start forms are made of, and what an application uses to show a form of its own choosing.
import { useCallback, useMemo, useRef } from 'react';
import { Alert, CircularProgress } from '@mui/material';
import type { FormDefinition } from '@orchestration/client';
import type { FormEvent, FormEventHandler } from './events';
import type { DesignerHooks } from './formContext';
import { useForm } from './hooks';
import { usePlatform } from './provider';
import { SchemaForm } from './SchemaForm';

export interface FormViewProps {
  /** The form to show, or its key to load it */
  form?: FormDefinition;
  formKey?: string;
  /** Case data: fields with the same name start from it; names in form.context are shown read-only above */
  caseData?: Record<string, unknown>;
  /** Everything read-only, no submit button */
  readOnly?: boolean;
  submitLabel?: string;
  busy?: boolean;
  /** The values when the form is submitted (hidden fields removed); absent means the form cannot be submitted */
  onSubmit?: (values: Record<string, unknown>) => void;
  onChange?: (values: Record<string, unknown>) => void;
  /** Every event of this form; the provider's onEvent hears them too */
  onEvent?: FormEventHandler;
  /** Metadata put on the events */
  taskId?: string;
  processInstanceId?: string;
  /** Bundled forms to fall back on when the key was never published */
  fallbackForms?: FormDefinition[];
  /** Designer only */
  designer?: DesignerHooks;
  openTabs?: Record<string, number>;
  onOpenTab?: (pathKey: string, index: number) => void;
}

export function FormView({ form, formKey, caseData = {}, readOnly, submitLabel = 'Submit', busy, onSubmit, onChange, onEvent, taskId, processInstanceId, fallbackForms, designer, openTabs, onOpenTab }: FormViewProps) {
  const { onEvent: providerEvent } = usePlatform();
  const loaded = useForm(form ? null : formKey, useMemo(() => ({ fallback: fallbackForms }), [fallbackForms]));
  const definition = form ?? loaded;
  // The latest values, for events that carry no values of their own (an app component's)
  const latest = useRef<Record<string, unknown>>({});

  const raise = useCallback(
    (event: Omit<FormEvent, 'formKey' | 'taskId' | 'processInstanceId'>) => {
      const full: FormEvent = { ...event, formKey: definition?.key ?? formKey ?? '', taskId, processInstanceId };
      onEvent?.(full);
      providerEvent?.(full);
    },
    [definition?.key, formKey, taskId, processInstanceId, onEvent, providerEvent]
  );

  if (definition === undefined) return <CircularProgress size={24} sx={{ m: 2 }} />;
  if (definition === null) return <Alert severity="warning">There is no form called “{formKey}”.</Alert>;

  return (
    <SchemaForm
      form={definition}
      context={caseData}
      submitLabel={submitLabel}
      busy={busy}
      readOnly={readOnly ?? (!onSubmit && !designer)}
      designer={designer}
      openTabs={openTabs}
      onOpenTab={onOpenTab}
      onSubmit={(values) => {
        raise({ type: 'submit', values });
        onSubmit?.(values);
      }}
      onChange={(values) => {
        latest.current = values;
        raise({ type: 'change', values });
        onChange?.(values);
      }}
      emit={(type, name, payload) =>
        type === 'action'
          ? // an action button sends the form's scope as its payload: that is the values
            raise({ type, name, values: (payload as Record<string, unknown> | undefined) ?? latest.current })
          : raise({ type, name, payload, values: latest.current })
      }
    />
  );
}
