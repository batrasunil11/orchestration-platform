// One section per kind of element, written in business language. Each reads the business object on
// every render (the panel re-renders on every diagram change) and writes through elementModel.ts.
import { useEffect, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { is } from 'bpmn-js/lib/util/ModelUtil';
import type { DiagramElement, ModdleElement, Writer } from '../services';
import { ALL_DECISIONS } from '../../usecases/catalog';
import { groupLabel } from '../../personas';
import { summariseDecision, type DecisionSummary } from '../dmnSummary';
import { describeCondition, formatCondition, OPERATORS, parseCondition, type Operator, type SimpleCondition } from './condition';
import {
  agentTopic,
  bo,
  conditionBody,
  connectorName,
  decisionKey,
  errorCode,
  isDefaultFlow,
  messageDefinition,
  messageName,
  multiInstance,
  MULTI_INSTANCE_VARIABLES,
  outMappings,
  SERVICE_KINDS,
  serviceKind,
  setAgentTopic,
  setCondition,
  setConnector,
  setDecisionKey,
  setDefaultFlow,
  setErrorCode,
  setExpression,
  setMessageName,
  setMultiInstance,
  setOutMappings,
  setProps,
  setServiceKind,
  setTimerDuration,
  timerDefinition,
  timerDuration,
  type Mapping,
  type MultiInstance,
  type ServiceKind
} from './elementModel';
import { ChoiceProp, DurationProp, Section, SelectProp, SwitchProp, TextProp, VariableChips } from './fields';
import type { EditorCatalog } from './PropertiesPanel';
import { ConnectorsDialog } from '../../data/ConnectorsDialog';
import { NO_VARIABLES, VariablePicker, type VariableContext } from './VariablePicker';
import { describeSetData, formatSetData, parseSetData, SET_DATA_KINDS, type SetData, type SetDataKind } from './setData';
import { client } from '../../client';

export interface SectionProps {
  element: DiagramElement;
  w: Writer;
  catalog: EditorCatalog;
  definitions: ModdleElement;
  variables: VariableContext;
  /** Connectors or data sources were defined meanwhile: reload the catalogue */
  refreshCatalog?: () => void;
  onOpenDecision?: (key: string) => void;
  onOpenForm?: (key: string) => void;
}

function OpenFormButton({ formKey, onOpenForm }: { formKey: string | undefined; onOpenForm?: (key: string) => void }) {
  if (!formKey || !onOpenForm) return null;
  return (
    <Button size="small" endIcon={<OpenInNewIcon />} onClick={() => onOpenForm(formKey)} sx={{ alignSelf: 'flex-start' }}>
      Open form
    </Button>
  );
}

export function ElementSections(props: SectionProps) {
  const b = bo(props.element);
  if (is(b, 'bpmn:Process')) return <ProcessSection {...props} />;
  if (is(b, 'bpmn:UserTask')) return <UserTaskSection {...props} />;
  if (is(b, 'bpmn:ServiceTask')) return <ServiceTaskSection {...props} />;
  if (is(b, 'bpmn:CallActivity')) return <CallActivitySection {...props} />;
  if (is(b, 'bpmn:SequenceFlow')) return <FlowSection {...props} />;
  if (is(b, 'bpmn:ExclusiveGateway') || is(b, 'bpmn:InclusiveGateway')) return <GatewaySection {...props} />;
  if (is(b, 'bpmn:ParallelGateway')) {
    return (
      <Typography variant="body2" color="text.secondary">
        All outgoing paths run at the same time; a matching parallel gateway waits for all of them.
      </Typography>
    );
  }
  if (is(b, 'bpmn:StartEvent')) return <StartSection {...props} />;
  if (is(b, 'bpmn:EndEvent')) return <EndSection {...props} />;
  if (is(b, 'bpmn:BoundaryEvent') || is(b, 'bpmn:IntermediateCatchEvent')) return <EventSection {...props} />;
  if (is(b, 'bpmn:SubProcess')) return <SubProcessSection {...props} />;
  return null;
}

/** Steps that can be repeated for each item of a list */
export const canRepeat = (b: ModdleElement) => is(b, 'bpmn:UserTask') || is(b, 'bpmn:ServiceTask') || is(b, 'bpmn:CallActivity') || is(b, 'bpmn:SubProcess');

function SubProcessSection({ element, w, variables }: SectionProps) {
  return (
    <Section>
      <Typography variant="body2" color="text.secondary">
        A group of steps with its own start and end. Draw the steps inside it; repeat the whole group for each item of a list below.
      </Typography>
      <RepeatSection element={element} w={w} variables={variables} />
    </Section>
  );
}

/** "Do this for each item": one copy of the step per item of a list, all at once or one after another */
export function RepeatSection({ element, w, variables = NO_VARIABLES }: { element: DiagramElement; w: Writer; variables?: VariableContext }) {
  const b = bo(element);
  const mi = multiInstance(b);
  const update = (patch: Partial<MultiInstance>) => setMultiInstance(w, element, { collection: '', elementVariable: 'item', sequential: false, ...mi, ...patch });
  return (
    <Box sx={{ pt: 0.5 }} data-testid="repeat-section">
      <SwitchProp
        label="Repeat for each item of a list"
        checked={mi !== null}
        onChange={(on) => setMultiInstance(w, element, on ? { collection: '', elementVariable: 'item', sequential: false } : null)}
        helper={mi ? undefined : 'For example one review per facility, or one draft per section.'}
      />
      {mi && (
        <Stack spacing={1.5} sx={{ pl: 1, borderLeft: 2, borderColor: 'divider', mt: 1 }}>
          <VariablePicker label="List (case data field)" value={mi.collection} variables={variables} onCommit={(collection) => update({ collection })} placeholder="facilities" helper="A list in the case data: a table field of a form, or what a connector returned." error={!mi.collection} />
          <TextProp label="Each item is called" value={mi.elementVariable} onCommit={(elementVariable) => update({ elementVariable: elementVariable || 'item' })} mono helper={`Inside this step the current item is ${mi.elementVariable || 'item'} (use ${mi.elementVariable || 'item'}.name in forms and rules); the engine also sets ${MULTI_INSTANCE_VARIABLES.join(', ')}.`} />
          <SelectProp
            label="Run"
            value={mi.sequential ? 'sequential' : 'parallel'}
            options={[
              { value: 'parallel', label: 'All at once', hint: 'Every copy starts immediately; the step is done when all are' },
              { value: 'sequential', label: 'One after another', hint: 'The next copy starts when the previous one finishes' }
            ]}
            onChange={(v) => update({ sequential: v === 'sequential' })}
          />
          <TextProp label="Stop early when (optional)" value={mi.completionCondition} onCommit={(v) => update({ completionCondition: v.trim() || undefined })} mono placeholder="${nrOfCompletedInstances >= 2}" helper="Leave empty to wait for every item." />
          <Alert severity="info" sx={{ py: 0 }}>
            <Typography variant="caption">
              What a repeated human task writes stays with its own copy. To keep results for the whole case, write them into a list with a Set case data step (Append to list), or read them in a sub-process that follows.
            </Typography>
          </Alert>
        </Stack>
      )}
    </Box>
  );
}

/** "Credit analysts (CREDIT_ANALYST)" from the directory, or a readable form of the id */
const groupName = (catalog: EditorCatalog, id: string) => {
  const info = catalog.groupInfo?.find((g) => g.id === id);
  return `${info?.label ?? groupLabel(id)} (${id})`;
};

/** Who is in the queue, so the modeller sees the task will reach someone */
const queueHelper = (catalog: EditorCatalog, value: string | undefined) => {
  if (!value || value.startsWith('${')) return 'Pick a group (a queue), or type ${variable} when a rules table decides the queue.';
  const members = (catalog.people ?? []).filter((p) => value.split(',').some((g) => p.groups.includes(g.trim())));
  const info = catalog.groupInfo?.find((g) => g.id === value.trim());
  return `${info?.description ? `${info.description}. ` : ''}${members.length ? `In this queue: ${members.map((p) => p.name).join(', ')}.` : 'Nobody in the directory belongs to this group yet.'}`;
};

function ProcessSection({ element, w, catalog }: SectionProps) {
  const b = bo(element);
  return (
    <Section>
      <TextProp label="Process name" value={b.name} onCommit={(v) => setProps(w, element, { name: v || undefined })} />
      <TextProp
        label="Key"
        value={b.id}
        mono
        helper="Technical name used to start the process; letters, digits and underscores."
        onCommit={(v) => /^[A-Za-z_][\w-]*$/.test(v) && setProps(w, element, { id: v })}
      />
      <ChoiceProp
        label="Who may start it"
        value={b.get('flowable:candidateStarterGroups')}
        options={catalog.groups}
        optionLabel={(g) => groupName(catalog, g)}
        onCommit={(v) => setProps(w, element, { 'flowable:candidateStarterGroups': v || undefined })}
        helper="Leave empty for anyone. Comma-separate several groups."
      />
      <Typography variant="body2" color="text.secondary">
        Click a step to see and change what it does. The start form is set on the start event.
      </Typography>
    </Section>
  );
}

function StartSection({ element, w, catalog, onOpenForm }: SectionProps) {
  const b = bo(element);
  const timer = timerDefinition(b);
  return (
    <Section>
      {timer ? (
        <DurationProp label="Starts every" value={timer.timeCycle?.body ?? timerDuration(b)} onChange={(iso) => setTimerDuration(w, element, iso)} />
      ) : (
        <>
          <SelectProp
            label="Start form"
            value={b.get('flowable:formKey')}
            options={catalog.forms.map((f) => ({ value: f.key, label: f.title, hint: f.key }))}
            emptyLabel="No form (started by a system or feed)"
            onChange={(v) => setProps(w, element, { 'flowable:formKey': v || undefined })}
            helper="The form a person fills in to start a case. Its fields become the case's first data."
          />
          <OpenFormButton formKey={b.get('flowable:formKey')} onOpenForm={onOpenForm} />
        </>
      )}
    </Section>
  );
}

function UserTaskSection({ element, w, catalog, variables, onOpenForm }: SectionProps) {
  const b = bo(element);
  return (
    <Section>
      <SelectProp
        label="Form"
        value={b.get('flowable:formKey')}
        options={catalog.forms.map((f) => ({ value: f.key, label: f.title, hint: f.key }))}
        onChange={(v) => setProps(w, element, { 'flowable:formKey': v || undefined })}
        error={!b.get('flowable:formKey')}
        helper="What the person sees and fills in. Fields named like existing case data start with the current value."
      />
      <OpenFormButton formKey={b.get('flowable:formKey')} onOpenForm={onOpenForm} />
      <ChoiceProp
        label="Queue (group)"
        value={b.get('flowable:candidateGroups')}
        options={catalog.groups}
        optionLabel={(g) => (g.startsWith('${') ? g : groupName(catalog, g))}
        onCommit={(v) => setProps(w, element, { 'flowable:candidateGroups': v || undefined })}
        error={!b.get('flowable:candidateGroups') && !b.get('flowable:assignee')}
        helper={queueHelper(catalog, b.get('flowable:candidateGroups'))}
      />
      <DurationProp
        label="Due in"
        value={b.get('flowable:dueDate')}
        onChange={(iso) => setProps(w, element, { 'flowable:dueDate': iso ?? undefined })}
        helper="Counted from when the task is created; overdue tasks are flagged in the inbox."
      />
      <TextProp
        label="Priority"
        value={b.get('flowable:priority')}
        onCommit={(v) => setProps(w, element, { 'flowable:priority': v || undefined })}
        helper={"0 to 100, or an expression such as ${riskRating == 'HIGH' ? 80 : 50}"}
      />
      <VariablePicker
        label="Assign to one person (optional)"
        value={b.get('flowable:assignee')}
        variables={variables}
        people={catalog.people}
        expressions
        mono={false}
        onCommit={(v) => setProps(w, element, { 'flowable:assignee': v || undefined })}
        helper="Someone from the directory, ${initiator} (who started the case), or ${variable} holding a user id. Usually left empty so the queue picks the task up."
      />
      <RepeatSection element={element} w={w} variables={variables} />
    </Section>
  );
}

function useDecisionSummary(key: string | undefined): DecisionSummary | null | undefined {
  const [summary, setSummary] = useState<DecisionSummary | null | undefined>(undefined);
  useEffect(() => {
    if (!key) {
      setSummary(undefined);
      return;
    }
    let cancelled = false;
    client.models.latestSource('DMN', key)
      .catch(() => ALL_DECISIONS.find((d) => d.key === key)?.xml ?? null)
      .then((xml) => !cancelled && setSummary(xml ? summariseDecision(xml) : null));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return summary;
}

function RulesTaskFields({ element, w, catalog, onOpenDecision }: SectionProps) {
  const key = decisionKey(bo(element));
  const summary = useDecisionSummary(key);
  return (
    <>
      <SelectProp
        label="Rules table"
        value={key}
        options={catalog.decisions.map((d) => ({ value: d.key, label: d.name, hint: d.key }))}
        onChange={(v) => setDecisionKey(w, element, v || null)}
        error={!key}
        helper="The table's outputs become case data the next steps can use."
      />
      {key && summary && (
        <Stack spacing={1}>
          <VariableChips title="Reads" names={summary.inputs.map((i) => i.expression || i.label)} />
          <VariableChips title="Writes" names={summary.outputs.map((o) => o.name)} />
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
              {summary.rules} rules
            </Typography>
            {onOpenDecision && (
              <Button size="small" endIcon={<OpenInNewIcon />} onClick={() => onOpenDecision(key)}>
                Open table
              </Button>
            )}
          </Stack>
        </Stack>
      )}
      {key && summary === null && <Alert severity="warning">This table is not deployed yet, so its inputs and outputs cannot be shown.</Alert>}
    </>
  );
}

function ConnectorFields({ element, w, catalog, refreshCatalog }: SectionProps) {
  const name = connectorName(bo(element));
  const info = catalog.connectors.find((c) => c.name === name);
  const [manage, setManage] = useState(false);
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <Box sx={{ flex: 1 }}>
          <SelectProp
            label="Connector"
            value={name}
            options={catalog.connectors.map((c) => ({ value: c.name, label: c.label, hint: `${c.kind === 'http' ? 'defined under Data' : 'provided in code'} · ${c.name}` }))}
            onChange={(v) => setConnector(w, element, v || null, catalog.connectors.find((c) => c.name === v)?.kind === 'http' ? 'http' : 'java')}
            error={!info}
            helper={info?.kind === 'http' ? 'An HTTP connector defined under Data → Connectors; the engine makes the call.' : 'Connectors defined under Data call an API without code; the others are provided by developers.'}
          />
        </Box>
        <Button size="small" variant="outlined" onClick={() => setManage(true)} sx={{ whiteSpace: 'nowrap', mt: 0.25 }}>
          Connectors…
        </Button>
      </Stack>
      {info && (
        <Stack spacing={1}>
          <VariableChips title="Reads" names={info.reads} />
          <VariableChips title="Writes" names={info.writes} />
        </Stack>
      )}
      <ConnectorsDialog
        open={manage}
        initialName={info?.kind === 'http' ? name : undefined}
        onClose={(chosen) => {
          setManage(false);
          refreshCatalog?.();
          if (chosen) setConnector(w, element, chosen, 'http');
        }}
      />
    </>
  );
}

function AgentFields({ element, w, catalog }: SectionProps) {
  const topic = agentTopic(bo(element));
  const info = catalog.agents.find((a) => a.topic === topic);
  return (
    <>
      <SelectProp
        label="AI agent"
        value={topic}
        options={catalog.agents.map((a) => ({ value: a.topic, label: a.label, hint: a.topic }))}
        onChange={(v) => setAgentTopic(w, element, v || null)}
        error={!topic}
        helper="The agent picks the case up, works on it and writes its result back as case data."
      />
      {info && (
        <Stack spacing={1}>
          <Typography variant="body2">{info.description}</Typography>
          <VariableChips title="Reads" names={info.reads} />
          <VariableChips title="Writes" names={info.writes} />
        </Stack>
      )}
      <Alert severity="info" sx={{ py: 0 }}>
        Attach a timer to this step so a person takes over when the agent does not answer in time.
      </Alert>
    </>
  );
}

function SetDataFields({ element, w, variables }: SectionProps) {
  const expression: string | undefined = bo(element).get('flowable:expression');
  const parsed = parseSetData(expression);
  const [draft, setDraft] = useState<SetData>(parsed ?? { name: '', kind: 'value', value: '' });
  useEffect(() => {
    setDraft(parseSetData(expression) ?? { name: '', kind: 'value', value: '' });
  }, [expression]);

  const commit = (next: SetData) => {
    setDraft(next);
    if (next.kind === 'expression') {
      if ((next.raw ?? '') !== (expression ?? '')) setExpression(w, element, next.raw || null);
      return;
    }
    if (!next.name.trim()) return;
    if (next.kind === 'copy' && !/^[A-Za-z_][\w.]*$/.test((next.value ?? '').trim())) return;
    const formatted = formatSetData(next);
    if (formatted !== expression) setExpression(w, element, formatted);
  };
  const kind = draft.kind;
  return (
    <>
      <SelectProp
        label="How the value is made"
        value={kind}
        options={SET_DATA_KINDS.map((k) => ({ value: k.value, label: k.label, hint: k.hint }))}
        onChange={(v) => commit({ ...draft, kind: v as SetDataKind, raw: v === 'expression' ? (expression ?? formatSetData(draft)) : undefined })}
      />
      {kind === 'expression' ? (
        <TextProp label="Expression" value={draft.raw ?? expression} mono multiline onCommit={(v) => commit({ ...draft, kind: 'expression', raw: v })} helper="For example ${execution.setVariable('x', someBean.compute(y))}. The helpers dates, text and lists are available." />
      ) : (
        <>
          <VariablePicker label="Set case data field" value={draft.name} variables={variables} writing onCommit={(name) => commit({ ...draft, name })} helper="An existing field to overwrite, or a new name." />
          {kind === 'value' && <TextField size="small" label="To value" value={draft.value ?? ''} onChange={(e) => setDraft({ ...draft, value: e.target.value })} onBlur={() => commit(draft)} helperText="Text, a number, or yes/no (true/false)." />}
          {kind === 'copy' && <VariablePicker label="From field" value={draft.value ?? ''} variables={variables} onCommit={(value) => commit({ ...draft, value })} helper="The field to copy; counterparty.value reads into a record." />}
          {kind === 'reference' && <TextField size="small" label="Prefix" value={draft.prefix ?? ''} onChange={(e) => setDraft({ ...draft, prefix: e.target.value })} onBlur={() => commit(draft)} placeholder="CR-" helperText={`Result: ${draft.prefix ?? ''}3F2A9C1B (the first 8 characters of the case id, upper case).`} />}
          {kind === 'join' && (
            <TextField
              size="small"
              label="Text"
              multiline
              minRows={2}
              value={draft.template ?? ''}
              onChange={(e) => setDraft({ ...draft, template: e.target.value })}
              onBlur={() => commit(draft)}
              placeholder="Credit limit {{requestedAmount}} for {{counterparty.label}}"
              helperText="{{field}} is replaced with the case value; dotted paths read into records."
            />
          )}
          {kind === 'append' && <VariablePicker label="Item to append" value={draft.value ?? ''} variables={variables} onCommit={(value) => commit({ ...draft, value })} helper="A field (its value is added), or text in quotes ('Escalated')." />}
          {(kind === 'today' || kind === 'now') && (
            <Typography variant="caption" color="text.secondary">
              Stored as an ISO date{kind === 'now' ? ' and time' : ''}; forms show it formatted.
            </Typography>
          )}
          {draft.name && (
            <Typography variant="body2" color="text.secondary" data-testid="set-data-summary">
              {describeSetData(draft)}
            </Typography>
          )}
        </>
      )}
    </>
  );
}

function ServiceTaskSection(props: SectionProps) {
  const { element, w, variables } = props;
  const kind = serviceKind(bo(element));
  const known = SERVICE_KINDS.find((k) => k.value === kind)!;
  return (
    <Section>
      <SelectProp
        label="What this step does"
        value={kind}
        options={SERVICE_KINDS.filter((k) => k.value !== 'unset' || kind === 'unset').map((k) => ({ value: k.value, label: k.label, hint: k.description }))}
        onChange={(v) => v && setServiceKind(w, element, v as ServiceKind)}
        error={kind === 'unset'}
        helper={known.description}
      />
      {kind === 'rules' && <RulesTaskFields {...props} />}
      {kind === 'connector' && <ConnectorFields {...props} />}
      {kind === 'agent' && <AgentFields {...props} />}
      {kind === 'expression' && <SetDataFields {...props} />}
      <RepeatSection element={element} w={w} variables={variables} />
    </Section>
  );
}

function CallActivitySection({ element, w, catalog, variables }: SectionProps) {
  const b = bo(element);
  const [rows, setRows] = useState<Mapping[]>(outMappings(b));
  const [draft, setDraft] = useState<Mapping>({ source: '', target: '' });
  useEffect(() => setRows(outMappings(b)), [b, b.extensionElements]);
  const save = (next: Mapping[]) => {
    setRows(next);
    setOutMappings(w, element, next);
  };
  return (
    <Section>
      <SelectProp
        label="Process to call"
        value={b.calledElement}
        options={catalog.processes.map((p) => ({ value: p.key, label: p.name, hint: p.key }))}
        onChange={(v) => setProps(w, element, { calledElement: v || undefined })}
        error={!b.calledElement}
        helper="Runs as its own case; this step waits until it finishes."
      />
      <SwitchProp
        label="Pass all case data to it"
        checked={b.get('flowable:inheritVariables') === true}
        onChange={(v) => setProps(w, element, { 'flowable:inheritVariables': v || undefined })}
      />
      <Box>
        <Typography variant="caption" color="text.secondary">
          Results to copy back when it finishes
        </Typography>
        <Stack spacing={0.5} sx={{ mt: 0.5 }}>
          {rows.map((m, i) => (
            <Stack key={`${m.source}-${i}`} direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12, flexGrow: 1 }}>
                {m.source}
                {m.target && m.target !== m.source ? ` → ${m.target}` : ''}
              </Typography>
              <IconButton size="small" aria-label={`remove ${m.source}`} onClick={() => save(rows.filter((_, j) => j !== i))}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
          <Stack direction="row" spacing={0.5}>
            <TextField size="small" label="Field" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} sx={{ flex: 1 }} />
            <TextField size="small" label="Copy as" value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} sx={{ flex: 1 }} />
            <Button
              size="small"
              disabled={!draft.source.trim()}
              onClick={() => {
                save([...rows, { source: draft.source.trim(), target: (draft.target || draft.source).trim() }]);
                setDraft({ source: '', target: '' });
              }}
            >
              Add
            </Button>
          </Stack>
        </Stack>
      </Box>
      <RepeatSection element={element} w={w} variables={variables} />
    </Section>
  );
}

function ConditionBuilder({ element, w, variables }: SectionProps) {
  const body = conditionBody(bo(element));
  const parsed = parseCondition(body);
  const [advanced, setAdvanced] = useState(Boolean(body) && !parsed);
  const [draft, setDraft] = useState<SimpleCondition>(parsed ?? { variable: '', operator: '==', value: '' });
  useEffect(() => {
    const p = parseCondition(body);
    if (p) setDraft(p);
    else if (!body) setDraft({ variable: '', operator: '==', value: '' });
  }, [body]);

  const commit = (next: SimpleCondition) => {
    setDraft(next);
    if (!next.variable.trim()) return;
    const op = OPERATORS.find((o) => o.value === next.operator)!;
    if (op.needsValue && !next.value.trim()) return;
    const formatted = formatCondition({ ...next, variable: next.variable.trim() });
    if (formatted !== body) setCondition(w, element, formatted);
  };

  if (advanced) {
    return (
      <>
        <TextProp label="Condition (expression)" value={body} mono multiline onCommit={(v) => setCondition(w, element, v || null)} helper={"For example ${riskRating == 'HIGH' && exposure > 1000000}"} />
        <Button size="small" onClick={() => setAdvanced(false)}>
          Use the simple form instead
        </Button>
      </>
    );
  }
  const op = OPERATORS.find((o) => o.value === draft.operator)!;
  return (
    <>
      <Typography variant="caption" color="text.secondary">
        Follow this path when…
      </Typography>
      <VariablePicker
        label="Case data field"
        value={draft.variable}
        variables={variables}
        onCommit={(variable) => {
          const next = { ...draft, variable };
          setDraft(next);
          commit(next);
        }}
        placeholder="riskRating"
      />
      <TextField select size="small" label="Operator" value={draft.operator} onChange={(e) => commit({ ...draft, operator: e.target.value as Operator })}>
        {OPERATORS.map((o) => (
          <MenuItem key={o.value} value={o.value}>
            {o.label}
          </MenuItem>
        ))}
      </TextField>
      {op.needsValue && (
        <TextField size="small" label="Value" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} onBlur={() => commit(draft)} placeholder="HIGH" />
      )}
      <Typography variant="body2">{body ? describeCondition(body) : 'No condition yet.'}</Typography>
      <Button size="small" onClick={() => setAdvanced(true)}>
        Write an expression instead
      </Button>
    </>
  );
}

function FlowSection(props: SectionProps) {
  const { element, w } = props;
  const b = bo(element);
  const source = element.source ? bo(element.source) : undefined;
  const fromGateway = source && (is(source, 'bpmn:ExclusiveGateway') || is(source, 'bpmn:InclusiveGateway'));
  if (!fromGateway) {
    return (
      <Typography variant="body2" color="text.secondary">
        Paths out of a step are always followed. Conditions belong on paths leaving a decision (diamond).
      </Typography>
    );
  }
  const isDefault = isDefaultFlow(b);
  return (
    <Section>
      <SwitchProp
        label="Otherwise path"
        checked={isDefault}
        onChange={(v) => setDefaultFlow(w, element, v)}
        helper="Followed when no other path's condition matches. Every decision should have one."
      />
      {!isDefault && <ConditionBuilder {...props} />}
    </Section>
  );
}

function GatewaySection({ element, w }: SectionProps) {
  const b = bo(element);
  // Diagram connections rather than b.outgoing: files without <outgoing> elements leave that empty
  const outgoing: ModdleElement[] = (element.outgoing ?? []).map((c) => bo(c)).filter((f) => is(f, 'bpmn:SequenceFlow'));
  const flowLabel = (f: ModdleElement) => f.name || `to ${f.targetRef?.name ?? f.targetRef?.id ?? '?'}`;
  return (
    <Section>
      <Typography variant="body2" color="text.secondary">
        {is(b, 'bpmn:ExclusiveGateway') ? 'Exactly one outgoing path is followed: the first whose condition matches, otherwise the "otherwise" path.' : 'Every outgoing path whose condition matches is followed.'}
      </Typography>
      <SelectProp
        label="Otherwise path"
        value={b.default?.id}
        options={outgoing.map((f) => ({ value: f.id, label: flowLabel(f) }))}
        emptyLabel="None (a case fails when nothing matches)"
        onChange={(v) => {
          const flow = outgoing.find((f) => f.id === v);
          setProps(w, element, { default: flow });
          if (flow) {
            const flowElement = (element.outgoing ?? []).find((e) => e.id === v);
            if (flowElement) setCondition(w, flowElement, null);
          }
        }}
      />
      <Box>
        <Typography variant="caption" color="text.secondary">
          Paths (click one in the diagram to edit its condition)
        </Typography>
        {outgoing.map((f) => (
          <Typography key={f.id} variant="body2">
            • {flowLabel(f)}: {b.default === f ? 'otherwise' : describeCondition(conditionBody(f))}
          </Typography>
        ))}
      </Box>
    </Section>
  );
}

function EventSection({ element, w, definitions }: SectionProps) {
  const b = bo(element);
  const boundary = is(b, 'bpmn:BoundaryEvent');
  if (timerDefinition(b)) {
    return (
      <Section>
        <DurationProp label={boundary ? 'After' : 'Wait for'} value={timerDuration(b)} onChange={(iso) => setTimerDuration(w, element, iso)} helper={boundary ? 'Counted from when the step starts.' : undefined} />
        {boundary && (
          <SelectProp
            label="When the time is up"
            value={b.cancelActivity === false ? 'parallel' : 'interrupt'}
            options={[
              { value: 'interrupt', label: 'Stop the step and follow this path', hint: 'For fallbacks: the original step is cancelled.' },
              { value: 'parallel', label: 'Keep the step and also follow this path', hint: 'For reminders and escalations: the original step continues.' }
            ]}
            onChange={(v) => setProps(w, element, { cancelActivity: v !== 'parallel' })}
          />
        )}
      </Section>
    );
  }
  if (b.eventDefinitions?.some((d: ModdleElement) => is(d, 'bpmn:ErrorEventDefinition'))) {
    return (
      <Section>
        <TextProp label="Error code" value={errorCode(b)} mono onCommit={(v) => setErrorCode(w, element, definitions, v || null)} helper="Leave empty to catch any error, for example CONNECTOR_FAILED." />
      </Section>
    );
  }
  if (messageDefinition(b)) {
    return (
      <Section>
        <TextProp
          label="Message name"
          value={messageName(b)}
          mono
          onCommit={(v) => setMessageName(w, element, definitions, v.trim() || null)}
          placeholder="documentsReceived"
          error={!messageName(b)}
          helper="The case waits here until this message arrives: from the Dashboard (Send a message), from another system (POST /api/cases/{id}/messages/{name}), or from a connector."
        />
        {boundary && (
          <SelectProp
            label="When the message arrives"
            value={b.cancelActivity === false ? 'parallel' : 'interrupt'}
            options={[
              { value: 'interrupt', label: 'Stop the step and follow this path', hint: 'For a pause or a cancellation: the step is abandoned.' },
              { value: 'parallel', label: 'Keep the step and also follow this path', hint: 'For a notification: the step continues.' }
            ]}
            onChange={(v) => setProps(w, element, { cancelActivity: v !== 'parallel' })}
          />
        )}
      </Section>
    );
  }
  return (
    <Typography variant="body2" color="text.secondary">
      Use the wrench on the element to make this a timer, an error or a message event.
    </Typography>
  );
}

function EndSection({ element, w, definitions }: SectionProps) {
  const b = bo(element);
  const withError = Boolean(errorCode(b) || b.eventDefinitions?.some((d: ModdleElement) => is(d, 'bpmn:ErrorEventDefinition')));
  return (
    <Section>
      <SwitchProp
        label="End with an error"
        checked={withError}
        onChange={(v) => setErrorCode(w, element, definitions, v ? 'FAILED' : null)}
        helper="A calling process can catch the error and react to it."
      />
      {withError && <TextProp label="Error code" value={errorCode(b)} mono onCommit={(v) => setErrorCode(w, element, definitions, v || null)} />}
    </Section>
  );
}

/** Every Flowable attribute of the element, for developers */
export function AdvancedSection({ element, w }: SectionProps) {
  const b = bo(element);
  const descriptors: { name: string; ns?: { prefix: string; name: string }; isAttr?: boolean }[] = b.$descriptor?.properties ?? [];
  const flowable = descriptors.filter((p) => p.ns?.prefix === 'flowable' && p.isAttr);
  const unknown: Record<string, string> = b.$attrs ?? {};
  return (
    <Accordion disableGutters variant="outlined" sx={{ '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography variant="body2">Advanced</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1.5}>
          <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
            {b.$type} · id {b.id}
          </Typography>
          {flowable.map((p) => (
            <TextProp key={p.ns!.name} label={p.ns!.name} value={b.get(p.ns!.name)} mono onCommit={(v) => setProps(w, element, { [p.ns!.name]: v || undefined })} />
          ))}
          {Object.entries(unknown).map(([k, v]) => (
            <Typography key={k} variant="caption" sx={{ fontFamily: 'monospace' }}>
              {k} = {String(v)}
            </Typography>
          ))}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
