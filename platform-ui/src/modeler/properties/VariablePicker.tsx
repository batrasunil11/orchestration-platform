// Picks a case data field by name: the catalogue of the process being edited (what each step writes),
// with a warning when the chosen one does not exist yet at the selected step. Free text stays allowed, so
// a brand-new name or an expression can be typed.
import { useEffect, useState } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import type { ProcessCatalog, VariableInfo } from '../../forms/variables/variableCatalog';
import { TYPE_LABELS } from '../../forms/variables/VariablesPanel';

/** What the panel knows about the process's data at the selected element */
export interface VariableContext {
  catalog: ProcessCatalog | null;
  /** Names that exist on some path before the selected element; null when unknown (no catalogue yet) */
  availableHere: Set<string> | null;
}

export const NO_VARIABLES: VariableContext = { catalog: null, availableHere: null };

interface VariablePickerProps {
  label: string;
  value: string | undefined | null;
  variables: VariableContext;
  onCommit: (name: string) => void;
  helper?: string;
  placeholder?: string;
  error?: boolean;
  /** Also offer `${name}` forms (queues decided by a rules table) */
  expressions?: boolean;
  /** The field is being written, not read: no "does not exist yet" warning */
  writing?: boolean;
  mono?: boolean;
  /** People from the directory, offered first (assignee pickers) */
  people?: { id: string; name: string; title?: string }[];
}

const describe = (v: VariableInfo) => {
  const by = v.sources[0];
  const type = TYPE_LABELS[v.type] === '?' ? '' : TYPE_LABELS[v.type];
  return [type, by ? `set by ${by.step}` : 'read only'].filter(Boolean).join(' · ');
};

export function VariablePicker({ label, value, variables, onCommit, helper, placeholder, error, expressions, writing, mono, people }: VariablePickerProps) {
  const [input, setInput] = useState(value ?? '');
  useEffect(() => setInput(value ?? ''), [value]);
  const all = variables.catalog?.variables ?? [];
  const names = all.map((v) => v.name);
  const personIds = (people ?? []).map((p) => p.id);
  const options = [...personIds, ...(expressions ? ['${initiator}', ...names.map((n) => `\${${n}}`)] : names)];
  const commit = (next: string | null) => {
    const v = (next ?? '').trim();
    if (v !== (value ?? '')) onCommit(v);
  };
  const plain = (value ?? '').replace(/^\$\{\s*|\s*\}$/g, '').split('.')[0];
  const known = all.find((v) => v.name === plain);
  const missingHere = !writing && plain && variables.availableHere && !variables.availableHere.has(plain);
  const isPerson = personIds.includes(value ?? '');
  const isExpression = (value ?? '').startsWith('${');
  const unknown = !writing && !isPerson && (!expressions || isExpression) && plain && variables.catalog && !known && !/^(execution|initiator|loopCounter|nrOf)/.test(plain);
  const warning = missingHere
    ? `${plain} does not exist yet when this step runs${known?.sources[0] ? ` (it is set by ${known.sources[0].step}, later)` : ''}.`
    : unknown
      ? `Nothing in this process sets ${plain}; it will be empty unless a form field, table, connector or step writes it.`
      : undefined;
  return (
    <Autocomplete
      freeSolo
      size="small"
      options={options}
      value={value ?? ''}
      inputValue={input}
      onInputChange={(_, v) => setInput(v)}
      onChange={(_, v) => commit(typeof v === 'string' ? v : null)}
      onBlur={() => commit(input)}
      filterOptions={(opts, { inputValue }) => {
        const text = inputValue.trim().toLowerCase().replace(/^\$\{\s*/, '');
        return opts.filter((o) => !text || o.toLowerCase().includes(text)).slice(0, 40);
      }}
      renderOption={(props, option) => {
        const { key: _key, ...rest } = props as typeof props & { key?: string };
        const person = people?.find((p) => p.id === option);
        const info = all.find((v) => v.name === option.replace(/^\$\{\s*|\s*\}$/g, ''));
        const here = variables.availableHere ? variables.availableHere.has(option.replace(/^\$\{\s*|\s*\}$/g, '')) : true;
        return (
          <li {...rest} key={option}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12.5, color: here || writing ? 'text.primary' : 'text.disabled' }}>
                {option}
              </Typography>
              {person && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {person.name}
                  {person.title ? ` · ${person.title}` : ''}
                </Typography>
              )}
              {option === '${initiator}' && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  whoever started the case
                </Typography>
              )}
              {info && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {describe(info)}
                  {!here && !writing ? ' · not yet at this step' : ''}
                </Typography>
              )}
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder}
          error={error}
          helperText={warning ?? helper}
          slotProps={{ ...params.slotProps, input: { ...params.slotProps.input, sx: mono === false ? undefined : { fontFamily: 'monospace', fontSize: 13 } }, formHelperText: { sx: warning ? { color: 'warning.main' } : undefined } }}
        />
      )}
    />
  );
}
