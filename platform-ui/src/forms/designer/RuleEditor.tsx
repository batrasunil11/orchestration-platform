// Editing a FEEL condition in business terms (variable · operator · value, joined with and/or), with
// the expression itself one click away for anything more complex.
import { useEffect, useState } from 'react';
import { Autocomplete, Box, Button, IconButton, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { SelectProp } from '../../modeler/properties/fields';
import { evaluateFeel, FEEL_OPERATORS, formatSimpleRule, parseSimpleRule, type Clause, type FeelOperator, type Rules, type RuleName, type SimpleRule } from '@orchestration/forms';

export interface VariableOption {
  name: string;
  /** Where it comes from, shown as a hint */
  hint?: string;
  /** Set before the step that shows this form (undefined when unknown) */
  available?: boolean;
  /** Written by a step of the process or a form (as opposed to typed in) */
  existing?: boolean;
  /** For this form's own fields: where else the variable is set, when it is */
  elsewhere?: string;
}

interface ConditionEditorProps {
  value: string | undefined;
  onChange: (expression: string | undefined) => void;
  variables: VariableOption[];
  /** Sample values, to show what the condition gives right now */
  scope: Record<string, unknown>;
  label?: string;
}

const EMPTY_CLAUSE: Clause = { variable: '', operator: '=', value: '' };

export function ConditionEditor({ value, onChange, variables, scope, label }: ConditionEditorProps) {
  const parsed = parseSimpleRule(value);
  const [advanced, setAdvanced] = useState(Boolean(value && !parsed));
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  const rule: SimpleRule = parsed ?? { join: 'and', clauses: [EMPTY_CLAUSE] };
  const result = value ? evaluateFeel(value, scope) : null;

  const commit = (next: SimpleRule) => {
    const expression = formatSimpleRule(next);
    onChange(expression || undefined);
  };
  const setClause = (i: number, patch: Partial<Clause>) => commit({ ...rule, clauses: rule.clauses.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <Stack spacing={1}>
      <Stack direction="row" sx={{ alignItems: 'center' }}>
        <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
          {label ?? 'Condition'}
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={advanced ? 'advanced' : 'simple'}
          onChange={(_, v) => {
            if (!v) return;
            if (v === 'simple' && value && !parseSimpleRule(value)) return;
            setAdvanced(v === 'advanced');
          }}
          sx={{ '& .MuiToggleButton-root': { py: 0, px: 1, fontSize: 11, textTransform: 'none' } }}
        >
          <ToggleButton value="simple" disabled={Boolean(value && !parsed)} title={value && !parsed ? 'This expression is more than variable · operator · value' : undefined}>
            Simple
          </ToggleButton>
          <ToggleButton value="advanced">FEEL</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {advanced ? (
        <TextField
          size="small"
          fullWidth
          multiline
          minRows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text.trim() !== (value ?? '') && onChange(text.trim() || undefined)}
          placeholder='for example: riskRating = "HIGH" and not(sanctionsHit)'
          helperText={result?.error ? `Cannot read this: ${result.error}` : 'A FEEL expression over the case variables and the form’s fields; true applies the rule.'}
          error={Boolean(result?.error)}
          slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 12.5 } }, htmlInput: { 'aria-label': `${label ?? 'Condition'} expression` } }}
        />
      ) : (
        <Stack spacing={1}>
          {rule.clauses.map((clause, i) => {
            const op = FEEL_OPERATORS.find((o) => o.value === clause.operator)!;
            return (
              <Stack key={i} direction="row" spacing={0.5} sx={{ alignItems: 'flex-start' }}>
                {i > 0 && (
                  <TextField select size="small" value={rule.join} onChange={(e) => commit({ ...rule, join: e.target.value as 'and' | 'or' })} sx={{ width: 70 }} slotProps={{ htmlInput: { 'aria-label': 'join' } }}>
                    <MenuItem value="and">and</MenuItem>
                    <MenuItem value="or">or</MenuItem>
                  </TextField>
                )}
                <Autocomplete
                  freeSolo
                  size="small"
                  options={variables}
                  getOptionLabel={(o) => (typeof o === 'string' ? o : o.name)}
                  renderOption={(props, o) => (
                    <li {...props} key={o.name}>
                      <Box>
                        <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{o.name}</span>
                        {o.hint && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            {o.hint}
                          </Typography>
                        )}
                      </Box>
                    </li>
                  )}
                  value={clause.variable}
                  onChange={(_, v) => setClause(i, { variable: typeof v === 'string' ? v : (v?.name ?? '') })}
                  onInputChange={(_, v, reason) => reason === 'input' && setClause(i, { variable: v })}
                  renderInput={(params) => <TextField {...params} label={i === 0 ? 'Variable' : undefined} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, style: { fontFamily: 'monospace', fontSize: 13 } } }} />}
                  sx={{ flex: 1.4, minWidth: 120 }}
                />
                <TextField select size="small" value={clause.operator} onChange={(e) => setClause(i, { operator: e.target.value as FeelOperator })} sx={{ flex: 1, minWidth: 110 }} slotProps={{ htmlInput: { 'aria-label': 'operator' } }}>
                  {FEEL_OPERATORS.map((o) => (
                    <MenuItem key={o.value} value={o.value}>
                      {o.label}
                    </MenuItem>
                  ))}
                </TextField>
                {op.needsValue && (
                  <TextField
                    size="small"
                    value={clause.value}
                    onChange={(e) => setClause(i, { value: e.target.value })}
                    placeholder={clause.operator === 'in' ? 'A, B, C' : 'value'}
                    sx={{ flex: 1, minWidth: 90 }}
                    slotProps={{ htmlInput: { 'aria-label': i === 0 ? 'value' : `value ${i + 1}` } }}
                  />
                )}
                <IconButton
                  size="small"
                  aria-label="remove condition"
                  onClick={() => {
                    const clauses = rule.clauses.filter((_, j) => j !== i);
                    if (!clauses.length) onChange(undefined);
                    else commit({ ...rule, clauses });
                  }}
                >
                  <DeleteOutlineIcon fontSize="inherit" />
                </IconButton>
              </Stack>
            );
          })}
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Button size="small" onClick={() => commit({ ...rule, clauses: [...rule.clauses, EMPTY_CLAUSE] })}>
              + condition
            </Button>
            {value && (
              <Typography variant="caption" color={result?.error ? 'error' : 'text.secondary'} sx={{ fontFamily: 'monospace' }}>
                {result?.error ? 'cannot read' : `now: ${result?.value === true ? 'true' : result?.value === false ? 'false' : 'unknown'}`}
              </Typography>
            )}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}

export const RULE_LABELS: Record<RuleName, { label: string; always: string; never: string; help: string }> = {
  visible: { label: 'Visible', always: 'Always', never: 'Never', help: 'Hidden fields are neither validated nor submitted.' },
  disabled: { label: 'Disabled', always: 'Always', never: 'Never', help: 'Greyed out; its value is still submitted.' },
  readOnly: { label: 'Read-only', always: 'Always', never: 'Never', help: 'Shown but not editable.' },
  required: { label: 'Required', always: 'Yes', never: 'No', help: 'Must have a value before the form can be submitted.' }
};

interface RuleRowProps {
  name: RuleName;
  /** The static setting (required / read-only / disabled always on) */
  fixed: boolean;
  onFixed: (on: boolean) => void;
  rules: Rules | undefined;
  onRules: (rules: Rules | undefined) => void;
  variables: VariableOption[];
  scope: Record<string, unknown>;
  /** Visible has no "always on" switch */
  noFixed?: boolean;
}

/** One rule: never / always / when a condition holds */
export function RuleRow({ name, fixed, onFixed, rules, onRules, variables, scope, noFixed }: RuleRowProps) {
  const labels = RULE_LABELS[name];
  const expression = rules?.[name];
  const mode = expression ? 'when' : fixed ? 'always' : 'never';
  const setExpression = (next: string | undefined) => {
    const copy: Rules = { ...rules };
    if (next) copy[name] = next;
    else delete copy[name];
    onRules(Object.keys(copy).length ? copy : undefined);
  };
  return (
    <Box data-testid={`rule-${name}`}>
      <SelectProp
        label={labels.label}
        value={mode}
        options={[
          ...(name === 'visible' ? [{ value: 'never', label: labels.always }] : [{ value: 'never', label: labels.never }, ...(noFixed ? [] : [{ value: 'always', label: labels.always }])]),
          { value: 'when', label: 'When a condition holds…' }
        ]}
        onChange={(v) => {
          if (v === 'when') {
            onFixed(false);
            setExpression(expression ?? ' ');
          } else {
            setExpression(undefined);
            onFixed(v === 'always');
          }
        }}
        helper={mode === 'when' ? undefined : labels.help}
      />
      {mode === 'when' && (
        <Box sx={{ pl: 1, pt: 1, borderLeft: 2, borderColor: 'divider', ml: 0.5 }}>
          <ConditionEditor value={expression?.trim() || undefined} onChange={(e) => setExpression(e ?? ' ')} variables={variables} scope={scope} label={`${labels.label} when`} />
        </Box>
      )}
    </Box>
  );
}
