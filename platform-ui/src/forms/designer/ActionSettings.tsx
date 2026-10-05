// Settings of a Link cell and of an Action button: what it does and where the data comes from.
import { Box, Stack, TextField, Typography } from '@mui/material';
import { SelectProp, SwitchProp, TextProp } from '../../modeler/properties/fields';
import { ACTION_ICONS } from '@orchestration/forms';
import type { FieldSpec } from '../fieldModel';
import type { ActionIcon, ActionKind } from '@orchestration/forms';
import { VariableProp } from '../FieldEditor';
import type { VariableOption } from './RuleEditor';
import { useLookups } from './SourceSettings';

interface Props {
  field: FieldSpec;
  variables: VariableOption[];
  /** Names of the form's own data fields, for "write into" */
  fieldNames: string[];
  onChange: (patch: Partial<FieldSpec>) => void;
}

const ICON_OPTIONS = [{ value: '', label: 'No icon' }, ...ACTION_ICONS];

export function LinkSettings({ field, onChange }: Pick<Props, 'field' | 'onChange'>) {
  return (
    <>
      <TextProp label="Text" value={field.label} onCommit={(label) => onChange({ label })} helper="What people see; {{variable}} shows a case value." />
      <TextProp label="URL" value={field.href} onCommit={(href) => onChange({ href })} mono helper="https://… or /path; {{variable}} is filled from the case, for example https://crm.example.com/clients/{{counterparty.value}}" />
      <SwitchProp label="Show as a button" checked={Boolean(field.button)} onChange={(button) => onChange({ button: button || undefined })} />
      <SelectProp label="Icon" value={field.icon ?? ''} options={ICON_OPTIONS} onChange={(icon) => onChange({ icon: (icon || undefined) as ActionIcon | undefined })} />
    </>
  );
}

export function ActionSettings({ field, variables, fieldNames, onChange }: Props) {
  const [lookups] = useLookups();
  const action: ActionKind = field.action ?? 'openLink';
  const info = lookups.find((l) => l.name === field.lookup);
  const writes = field.writes ?? {};
  const writesText = Object.entries(writes)
    .map(([f, from]) => `${f} = ${from}`)
    .join('\n');
  return (
    <>
      <TextProp label="Button text" value={field.label} onCommit={(label) => onChange({ label })} />
      <SelectProp
        label="What it does"
        value={action}
        options={[
          { value: 'openLink', label: 'Open a link', hint: 'Another screen or system, in a new window' },
          { value: 'callSource', label: 'Call a data source and fill fields', hint: 'Fetch from an API (defined under Data) and write the reply into fields' },
          { value: 'download', label: 'Download a file', hint: 'A file held in a case variable or an upload field' },
          { value: 'appEvent', label: 'Tell the application', hint: 'Raises an event the application embedding the form handles (open a screen, print, ...)' }
        ]}
        onChange={(v) => onChange({ action: v as ActionKind })}
      />
      <SelectProp label="Icon" value={field.icon ?? ''} options={ICON_OPTIONS} onChange={(icon) => onChange({ icon: (icon || undefined) as ActionIcon | undefined })} />
      {action === 'openLink' && <TextProp label="URL" value={field.href} onCommit={(href) => onChange({ href })} mono helper="{{variable}} is filled from the case, URL-encoded." />}
      {action === 'appEvent' && <TextProp label="Event name" value={field.eventName} onCommit={(eventName) => onChange({ eventName: eventName.trim() || undefined })} mono helper="What the application listens for; the button text when empty. The form's values travel with it." />}
      {action === 'download' && <VariableProp label="File variable" value={field.variable ?? ''} variables={variables} onChange={(variable) => onChange({ variable })} helper="An upload field of this form or a case variable holding a file." />}
      {action === 'callSource' && (
        <Stack spacing={1}>
          <SelectProp
            label="Data source"
            value={field.lookup ?? ''}
            options={lookups.map((l) => ({ value: l.name, label: l.label, hint: `${l.kind === 'rest' ? 'API' : 'list'}${l.parameters.length ? ` · needs ${l.parameters.join(', ')}` : ''}` }))}
            onChange={(lookup) => onChange({ lookup, params: undefined })}
            emptyLabel="Choose a data source"
            helper={info?.description ?? 'Define sources under Data; the first entry the source returns is used.'}
          />
          {info && info.parameters.length > 0 && (
            <Box sx={{ pl: 1, borderLeft: 2, borderColor: 'divider' }}>
              <Stack spacing={1}>
                {info.parameters.map((p) => (
                  <VariableProp key={p} label={`${p} comes from`} value={field.params?.[p] ?? ''} variables={variables} onChange={(v) => onChange({ params: { ...field.params, [p]: v } })} helper="A field of this form or a case variable (dotted paths allowed)." />
                ))}
              </Stack>
            </Box>
          )}
          <VariableProp label="Search text comes from (optional)" value={field.query ?? ''} variables={variables} onChange={(query) => onChange({ query: query || undefined })} helper="Sent as the search text ({q}) of the source." />
          <TextField
            size="small"
            label="Write into fields, one per line"
            multiline
            minRows={2}
            defaultValue={writesText}
            onBlur={(e) => {
              const next: Record<string, string> = {};
              e.target.value
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .forEach((l) => {
                  const [f, from] = l.split('=').map((x) => x.trim());
                  if (f) next[f] = from || f;
                });
              onChange({ writes: Object.keys(next).length ? next : undefined });
            }}
            helperText={`field = reply field. Reply fields: value, label and every field of the record${fieldNames.length ? `. This form's fields: ${fieldNames.slice(0, 8).join(', ')}${fieldNames.length > 8 ? ', …' : ''}` : ''}`}
            slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 12.5 } } }}
          />
          <Typography variant="caption" color="text.secondary">
            Example: a “Refresh exposure” button calling the CRM clients source with clientId = counterparty.value and writing currentExposure = currentExposure.
          </Typography>
        </Stack>
      )}
    </>
  );
}
