import { useCallback, useEffect, useMemo, useState } from 'react';
import Form from '@rjsf/mui';
import validator from '@rjsf/validator-ajv8';
import { getDefaultFormState, type Experimental_DefaultFormStateBehavior, type RJSFSchema, type UiSchema } from '@rjsf/utils';
import { Box, Button, Stack, Typography } from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import type { FormRendererProps } from './FormRenderer';
import { PLATFORM_FIELDS, PLATFORM_WIDGETS } from './widgets/index';
import { LayoutObjectFieldTemplate } from './LayoutTemplate';
import { CaseDetails } from './display';
import { effectiveForm, scopeOf, withoutHidden } from './effectiveForm';
import { applyCalculations, calculationsOf } from './calculations';
import type { PlatformFormContext } from './formContext';
import { usePlatform } from './provider';

const TEMPLATES = { ObjectFieldTemplate: LayoutObjectFieldTemplate };

// A choice is not pre-selected just because its first option is a constant; explicit defaults still apply
const DEFAULTS_BEHAVIOUR: Experimental_DefaultFormStateBehavior = { constAsDefaults: 'never' };

type SchemaFormProps = FormRendererProps;

/** Every field the schema defines, including those shown under a condition */
function fieldNames(schema: Record<string, unknown>): string[] {
  const names = Object.keys((schema.properties as object | undefined) ?? {});
  ((schema.allOf as { then?: { properties?: object } }[] | undefined) ?? []).forEach((block) => names.push(...Object.keys(block.then?.properties ?? {})));
  return names;
}

/** Field names in a list of validation errors (".legalName" -> legalName) */
const errorFields = (errors: { property?: string }[]) => new Set(errors.map((e) => (e.property ?? '').replace(/^\./, '').split(/[.[]/)[0]).filter(Boolean));

/** Values with the schema's defaults filled in (what the form library would do itself on its next pass) */
const withDefaults = (schema: Record<string, unknown>, values: Record<string, unknown>) => (getDefaultFormState(validator, schema as RJSFSchema, values, schema as RJSFSchema, false, DEFAULTS_BEHAVIOUR) as Record<string, unknown> | undefined) ?? values;

// JSON Schema form (react-jsonschema-form with the MUI theme) plus a read-only context table.
// Fields whose name matches a case variable start with that value, so a task form edits case data.
// Rules (visible / disabled / read-only / required) are evaluated against the case data and the values
// typed so far on every change; hidden fields are neither validated nor submitted. Calculated fields
// are recomputed on every change.
export function SchemaForm({ form, context = {}, submitLabel, busy, onSubmit, onChange, designer, openTabs, onOpenTab, readOnly, emit }: SchemaFormProps) {
  const { components } = usePlatform();
  const contextRows = form.context.filter((name) => name in context);
  const initial = useMemo(
    () => Object.fromEntries(fieldNames(form.schema).filter((name) => context[name] !== undefined && context[name] !== null).map((name) => [name, context[name]])),
    [form, context]
  );
  const calculations = useMemo(() => calculationsOf(form), [form]);
  const [values, setValues] = useState<Record<string, unknown>>(() => applyCalculations(calculations, initial, scopeOf(context, initial)));
  // Case data can arrive after the form is shown (the inbox loads it when a task opens): fill what is still empty
  useEffect(() => {
    setValues((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.entries(initial).forEach(([k, v]) => {
        if (next[k] === undefined) {
          next[k] = v;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [initial]);
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(false);
  const [ownTabs, setOwnTabs] = useState<Record<string, number>>({});

  const scope = useMemo(() => scopeOf(context, values), [context, values]);
  const effective = useMemo(() => effectiveForm(form, scope, Boolean(designer)), [form, scope, designer]);

  const change = useCallback(
    (data: Record<string, unknown> | undefined) => {
      // Fields a rule has just revealed get their defaults here, so the form library sees settled data
      // (it drops a schema change whose defaults would alter the data mid-edit)
      const typed = applyCalculations(calculations, data ?? {}, scopeOf(context, data ?? {}));
      const schema = effectiveForm(form, scopeOf(context, typed), Boolean(designer)).schema;
      const next = withDefaults(schema, typed);
      setValues(next);
      onChange?.(next);
      if (live) setErrors(errorFields(validator.validateFormData(next, schema as RJSFSchema).errors));
    },
    [onChange, live, form, context, designer, calculations]
  );

  const hasDecisionButtons = Object.values((form.uiSchema ?? {}) as Record<string, unknown>).some((u) => u && typeof u === 'object' && (u as Record<string, unknown>)['ui:widget'] === 'decisionButtons');
  /** A decision button: the value is set and the form submitted (after validation) in one go */
  const decide = (name: string, value: unknown) => {
    const next = { ...values, [name]: value };
    const eff = effectiveForm(form, scopeOf(context, next));
    const result = validator.validateFormData(next, eff.schema as RJSFSchema);
    setValues(next);
    if (result.errors.length) {
      setLive(true);
      setErrors(errorFields(result.errors));
      return;
    }
    onSubmit(withoutHidden(next, eff.hidden));
  };

  const formContext: PlatformFormContext = {
    scope,
    caseData: context,
    errors,
    designer,
    openTabs: openTabs ?? ownTabs,
    setOpenTab: (key, index) => (onOpenTab ? onOpenTab(key, index) : setOwnTabs((t) => ({ ...t, [key]: index }))),
    decide: designer || readOnly ? undefined : decide,
    patch: designer || readOnly ? undefined : (patch) => change({ ...values, ...patch }),
    emit: designer ? undefined : emit,
    components
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Stack spacing={2}>
        {contextRows.length > 0 && <CaseDetails variables={contextRows} scope={context} />}
        <Form
          schema={effective.schema as RJSFSchema}
          uiSchema={{ ...(effective.uiSchema as UiSchema), ...(readOnly ? { 'ui:readonly': true } : {}), 'ui:submitButtonOptions': { norender: true } }}
          formData={values}
          formContext={formContext}
          validator={validator}
          widgets={PLATFORM_WIDGETS}
          fields={PLATFORM_FIELDS}
          templates={TEMPLATES}
          experimental_defaultFormStateBehavior={DEFAULTS_BEHAVIOUR}
          onChange={({ formData }) => change(formData as Record<string, unknown> | undefined)}
          onSubmit={({ formData }) => {
            setErrors(new Set());
            onSubmit(withoutHidden((formData as Record<string, unknown>) ?? {}, effective.hidden));
          }}
          onError={(errs) => {
            setLive(true);
            setErrors(errorFields(errs));
          }}
          liveValidate={live}
          showErrorList={false}
          noHtml5Validate
        >
          {designer ? (
            <Box sx={{ mt: 1 }}>
              <Button variant="contained" disabled sx={{ pointerEvents: 'none' }}>
                {submitLabel}
              </Button>
              <Typography variant="caption" color="text.secondary" sx={{ ml: 1.5 }}>
                Switch to Test to fill the form in.
              </Typography>
            </Box>
          ) : hasDecisionButtons || readOnly ? (
            <Box sx={{ mt: 0.5 }} />
          ) : (
            <Button type="submit" variant="contained" disabled={busy} sx={{ mt: 1 }}>
              {busy ? 'Working…' : submitLabel}
            </Button>
          )}
        </Form>
      </Stack>
    </LocalizationProvider>
  );
}
