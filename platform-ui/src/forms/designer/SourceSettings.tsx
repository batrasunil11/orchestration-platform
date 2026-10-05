// "Options come from": the settings shared by the drop-down, the autocomplete and the tree. A typed list,
// a case variable, or a data source (lookup); a lookup with placeholders in its URL shows which variable
// or field fills each one, so dependent drop-downs are set up here without any code.
import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import { SelectProp } from '../../modeler/properties/fields';
import type { FieldSpec } from '../fieldModel';
import type { VariableOption } from './RuleEditor';
import { VariableProp } from '../FieldEditor';
import { LookupsDialog } from '../../data/LookupsDialog';
import { type LookupInfo } from '@orchestration/client';
import { client } from '../../client';

/** The lookups the engine offers, loaded once and refreshed on demand */
export function useLookups(): [LookupInfo[], () => void] {
  const [lookups, setLookups] = useState<LookupInfo[]>([]);
  const [token, setToken] = useState(0);
  useEffect(() => {
    let cancelled = false;
    client.lookups.list(token > 0).then((l) => !cancelled && setLookups(l));
    return () => {
      cancelled = true;
    };
  }, [token]);
  return [lookups, () => setToken((t) => t + 1)];
}

interface SourceSettingsProps {
  field: FieldSpec;
  variables: VariableOption[];
  onChange: (changes: Partial<FieldSpec>) => void;
  /** Trees list only hierarchical lookups */
  hierarchical?: boolean;
  labels?: { source?: string; variable?: string };
}

export function SourceSettings({ field, variables, onChange, hierarchical, labels }: SourceSettingsProps) {
  const [lookups, refresh] = useLookups();
  const [manage, setManage] = useState(false);
  const source = field.source ?? 'options';
  const info = lookups.find((l) => l.name === field.lookup);
  const listed = hierarchical ? lookups.filter((l) => l.hierarchical) : lookups;
  return (
    <>
      <SelectProp
        label={labels?.source ?? 'Options come from'}
        value={source}
        options={[
          { value: 'options', label: hierarchical ? 'Options typed here' : 'A list typed here', hint: hierarchical ? 'VALUE | Label | PARENT nests one under another' : 'VALUE | Label, one per line' },
          { value: 'variable', label: 'A case variable', hint: hierarchical ? 'Items with value, label and parent, or nested children' : 'A list a connector or an earlier step put in the case: texts, or items with value and label' },
          { value: 'lookup', label: 'A data source', hint: 'Master data from an API or a list defined once under Data; searched as you type' }
        ]}
        onChange={(v) => onChange({ source: v as FieldSpec['source'], params: undefined })}
      />
      {source === 'variable' && <VariableProp label={labels?.variable ?? 'Variable holding the options'} value={field.sourceVariable ?? ''} variables={variables} onChange={(sourceVariable) => onChange({ sourceVariable })} helper="Filled by a connector, an agent or an earlier form; see the Variables panel." />}
      {source === 'lookup' && (
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <Box sx={{ flex: 1 }}>
              <SelectProp
                label="Data source"
                value={field.lookup ?? ''}
                options={listed.map((l) => ({ value: l.name, label: l.label, hint: `${l.kind === 'rest' ? 'API' : 'list'} · ${l.source}${l.parameters.length ? ` · needs ${l.parameters.join(', ')}` : ''}` }))}
                onChange={(lookup) => onChange({ lookup, params: undefined })}
                emptyLabel="Choose a data source"
                helper={info?.description || (lookups.length ? (hierarchical ? 'Only hierarchical data sources are listed.' : undefined) : 'No data sources available (is the engine running?)')}
              />
            </Box>
            <Button size="small" variant="outlined" startIcon={<SettingsIcon />} onClick={() => setManage(true)} sx={{ whiteSpace: 'nowrap', mt: 0.25 }}>
              Data sources…
            </Button>
          </Stack>
          {info && info.parameters.length > 0 && (
            <Box sx={{ pl: 1, borderLeft: 2, borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                This source needs {info.parameters.length === 1 ? 'a value' : 'values'} from the case or this form (a dependent list):
              </Typography>
              <Stack spacing={1}>
                {info.parameters.map((p) => (
                  <VariableProp
                    key={p}
                    label={`${p} comes from`}
                    value={field.params?.[p] ?? ''}
                    variables={variables}
                    onChange={(v) => onChange({ params: { ...field.params, [p]: v } })}
                    helper={`Variable or field; "counterparty.value" reads into a stored record. Empty = a variable named ${p}.`}
                  />
                ))}
              </Stack>
            </Box>
          )}
          {info && (
            <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Chip size="small" variant="outlined" label={info.kind === 'rest' ? 'REST API' : 'Static list'} />
              <Chip size="small" variant="outlined" label={info.source === 'built-in' ? 'built in' : info.source === 'config' ? 'application.yml' : 'defined under Data'} />
              {info.hierarchical && <Chip size="small" variant="outlined" label="hierarchy" />}
            </Stack>
          )}
          {source === 'lookup' && !field.lookup && (
            <Alert severity="info" sx={{ py: 0 }}>
              <Typography variant="caption">Pick a data source, or press Data sources… to define one from an API and try it.</Typography>
            </Alert>
          )}
        </Stack>
      )}
      <LookupsDialog
        open={manage}
        initialName={field.lookup}
        onClose={(chosen) => {
          setManage(false);
          refresh();
          if (chosen) onChange({ lookup: chosen, source: 'lookup' });
        }}
      />
    </>
  );
}
