// Reads and writes the Flowable-specific settings of diagram elements. Readers work on plain moddle
// business objects (so they are unit-testable); writers go through bpmn-js modelling so undo/redo and
// the XML stay consistent.
import { getBusinessObject, is } from 'bpmn-js/lib/util/ModelUtil';
import type { DiagramElement, ModdleElement, Writer } from '../services';

export type ServiceKind = 'rules' | 'connector' | 'agent' | 'expression' | 'unset';

export const SERVICE_KINDS: { value: ServiceKind; label: string; description: string }[] = [
  { value: 'rules', label: 'Rules task', description: 'Runs a rules table and stores its outputs as case data.' },
  { value: 'connector', label: 'Connector', description: 'Calls another system and stores what it returns.' },
  { value: 'agent', label: 'AI agent task', description: 'Hands the case to an AI agent; add a timer so a person takes over if it is slow.' },
  { value: 'expression', label: 'Set case data', description: 'Sets a value without calling anything.' },
  { value: 'unset', label: 'Not configured', description: 'Choose what this step does.' }
];

export const bo = (element: DiagramElement): ModdleElement => getBusinessObject(element as never);

export function serviceKind(businessObject: ModdleElement): ServiceKind {
  const type = businessObject.get('flowable:type');
  if (type === 'dmn') return 'rules';
  if (type === 'external-worker') return 'agent';
  if (businessObject.get('flowable:delegateExpression')) return 'connector';
  if (businessObject.get('flowable:expression')) return 'expression';
  return 'unset';
}

export const extensionValues = (businessObject: ModdleElement, type: string): ModdleElement[] =>
  ((businessObject.extensionElements?.values ?? []) as ModdleElement[]).filter((v) => is(v, type));

export function fieldValue(businessObject: ModdleElement, name: string): string | undefined {
  const field = extensionValues(businessObject, 'flowable:Field').find((f) => f.name === name);
  if (!field) return undefined;
  const value = field.string ?? field.stringValue ?? field.expression;
  return typeof value === 'string' ? value.trim() : undefined;
}

export const decisionKey = (businessObject: ModdleElement) => fieldValue(businessObject, 'decisionTableReferenceKey');

/**
 * The connector a step calls: a Java connector is the bean in ${name}; an HTTP connector (defined under
 * Data → Connectors) goes through ${httpConnector} and names its definition in the field "connector".
 */
export function connectorName(businessObject: ModdleElement): string | undefined {
  const m = /^\$\{\s*(\w+)\s*\}$/.exec(businessObject.get('flowable:delegateExpression') ?? '');
  if (!m) return undefined;
  if (m[1] === 'httpConnector') return fieldValue(businessObject, 'connector') || undefined;
  return m[1];
}

export const agentTopic = (businessObject: ModdleElement): string | undefined => businessObject.get('flowable:topic') || undefined;

export interface Mapping {
  source: string;
  target: string;
}

export const outMappings = (businessObject: ModdleElement): Mapping[] =>
  extensionValues(businessObject, 'flowable:Out').map((o) => ({ source: o.source ?? o.sourceExpression ?? '', target: o.target ?? '' }));

export const documentation = (businessObject: ModdleElement): string => businessObject.documentation?.[0]?.text ?? '';

export const timerDefinition = (businessObject: ModdleElement): ModdleElement | undefined =>
  (businessObject.eventDefinitions ?? []).find((d: ModdleElement) => is(d, 'bpmn:TimerEventDefinition'));

export const timerDuration = (businessObject: ModdleElement): string | undefined => timerDefinition(businessObject)?.timeDuration?.body;

export const errorDefinition = (businessObject: ModdleElement): ModdleElement | undefined =>
  (businessObject.eventDefinitions ?? []).find((d: ModdleElement) => is(d, 'bpmn:ErrorEventDefinition'));

export const errorCode = (businessObject: ModdleElement): string | undefined => errorDefinition(businessObject)?.errorRef?.errorCode;

export const messageDefinition = (businessObject: ModdleElement): ModdleElement | undefined =>
  (businessObject.eventDefinitions ?? []).find((d: ModdleElement) => is(d, 'bpmn:MessageEventDefinition'));

/** The name of the message an event waits for ("pause", "documentsReceived"); the bpmn:Message lives at definitions level */
export const messageName = (businessObject: ModdleElement): string | undefined => messageDefinition(businessObject)?.messageRef?.name;

export const conditionBody = (flow: ModdleElement): string | undefined => flow.conditionExpression?.body;

/** "Do this for each item": a step repeated over a list held in case data */
export interface MultiInstance {
  /** The case data field holding the list */
  collection: string;
  /** The name each item is known by inside the step */
  elementVariable: string;
  /** One after another instead of all at once */
  sequential: boolean;
  /** Stop early when this holds (JUEL), for example ${nrOfCompletedInstances >= 3} */
  completionCondition?: string;
}

export function multiInstance(businessObject: ModdleElement): MultiInstance | null {
  const lc = businessObject.loopCharacteristics;
  if (!lc || !is(lc, 'bpmn:MultiInstanceLoopCharacteristics')) return null;
  return {
    collection: lc.get('flowable:collection') ?? '',
    elementVariable: lc.get('flowable:elementVariable') ?? '',
    sequential: lc.isSequential === true,
    completionCondition: lc.completionCondition?.body || undefined
  };
}

/** Variables the engine provides inside a repeated step, besides the element variable */
export const MULTI_INSTANCE_VARIABLES = ['loopCounter', 'nrOfInstances', 'nrOfCompletedInstances', 'nrOfActiveInstances'];


export const isDefaultFlow = (flow: ModdleElement): boolean => flow.sourceRef?.default === flow;

/** "Set case data" tasks: ${execution.setVariable('name', value)} */
export interface SetVariable {
  name: string;
  /** The text, number or boolean to store; or the name of another field when reference is true */
  value: string;
  reference?: boolean;
}

const LITERAL = /^-?\d+(\.\d+)?$|^true$|^false$/;

export function parseSetVariable(expression: string | undefined): SetVariable | null {
  const m = /^\$\{\s*execution\.setVariable\(\s*'(\w+)'\s*,\s*(.+?)\s*\)\s*\}$/.exec(expression ?? '');
  if (!m) return null;
  const raw = m[2];
  const quoted = /^'((?:[^'\\]|\\.)*)'$/.exec(raw);
  if (quoted) return { name: m[1], value: quoted[1].replace(/\\'/g, "'") };
  if (LITERAL.test(raw)) return { name: m[1], value: raw };
  if (/^[A-Za-z_][\w.]*$/.test(raw)) return { name: m[1], value: raw, reference: true };
  return null;
}

export function formatSetVariable({ name, value, reference }: SetVariable): string {
  const v = value.trim();
  const literal = reference || LITERAL.test(v) ? v : `'${v.replace(/'/g, "\\'")}'`;
  return `\${execution.setVariable('${name}', ${literal})}`;
}

/** Friendly type label for the panel header */
export function elementLabel(businessObject: ModdleElement): string {
  if (is(businessObject, 'bpmn:Process')) return 'Process';
  if (is(businessObject, 'bpmn:UserTask')) return 'Human task';
  if (is(businessObject, 'bpmn:ServiceTask')) {
    return SERVICE_KINDS.find((k) => k.value === serviceKind(businessObject))!.label;
  }
  if (is(businessObject, 'bpmn:CallActivity')) return 'Call another process';
  if (is(businessObject, 'bpmn:SubProcess')) return 'Sub-process';
  if (is(businessObject, 'bpmn:ExclusiveGateway')) return 'Decision (one path)';
  if (is(businessObject, 'bpmn:ParallelGateway')) return 'Parallel (all paths)';
  if (is(businessObject, 'bpmn:InclusiveGateway')) return 'Inclusive (one or more paths)';
  if (is(businessObject, 'bpmn:StartEvent')) return timerDefinition(businessObject) ? 'Timer start' : 'Start';
  if (is(businessObject, 'bpmn:EndEvent')) return errorDefinition(businessObject) ? 'End with error' : 'End';
  if (is(businessObject, 'bpmn:BoundaryEvent')) {
    if (timerDefinition(businessObject)) return 'Timer on a step';
    if (errorDefinition(businessObject)) return 'Error on a step';
    if (messageDefinition(businessObject)) return 'Message on a step';
    return 'Event on a step';
  }
  if (is(businessObject, 'bpmn:IntermediateCatchEvent')) return timerDefinition(businessObject) ? 'Wait (timer)' : messageDefinition(businessObject) ? 'Wait for a message' : 'Wait for event';
  if (is(businessObject, 'bpmn:SequenceFlow')) return 'Path';
  if (is(businessObject, 'bpmn:Task')) return 'Task';
  if (is(businessObject, 'bpmn:TextAnnotation')) return 'Note';
  return String(businessObject.$type).replace('bpmn:', '');
}

/* ----------------------------- writers ----------------------------- */

export const setProps = (w: Writer, element: DiagramElement, props: Record<string, unknown>) =>
  w.modeling.updateProperties(element, props);

export function setDocumentation(w: Writer, element: DiagramElement, text: string) {
  const docs = text.trim() ? [w.bpmnFactory.create('bpmn:Documentation', { text })] : [];
  w.modeling.updateProperties(element, { documentation: docs });
}

function ensureExtensionElements(w: Writer, element: DiagramElement): ModdleElement {
  const businessObject = bo(element);
  if (!businessObject.extensionElements) {
    const ext = w.bpmnFactory.create('bpmn:ExtensionElements', { values: [] });
    w.modeling.updateProperties(element, { extensionElements: ext });
  }
  return businessObject.extensionElements;
}

export function setExtensionValues(w: Writer, element: DiagramElement, type: string, values: ModdleElement[]) {
  const ext = ensureExtensionElements(w, element);
  const others = (ext.values ?? []).filter((v: ModdleElement) => !is(v, type));
  values.forEach((v) => {
    v.$parent = ext;
  });
  w.modeling.updateModdleProperties(element, ext, { values: [...others, ...values] });
}

export function setField(w: Writer, element: DiagramElement, name: string, value: string | null) {
  const fields = extensionValues(bo(element), 'flowable:Field').filter((f) => f.name !== name);
  if (value !== null && value !== '') {
    fields.push(w.bpmnFactory.create('flowable:Field', { name, string: value }));
  }
  setExtensionValues(w, element, 'flowable:Field', fields);
}

export function setServiceKind(w: Writer, element: DiagramElement, kind: ServiceKind) {
  if (serviceKind(bo(element)) === kind) return;
  w.modeling.updateProperties(element, {
    'flowable:type': kind === 'rules' ? 'dmn' : kind === 'agent' ? 'external-worker' : undefined,
    'flowable:topic': undefined,
    'flowable:delegateExpression': undefined,
    // "Set case data" needs an expression to exist at all; it starts with a field to rename
    'flowable:expression': kind === 'expression' ? "${execution.setVariable('newField', '')}" : undefined,
    'flowable:class': undefined
  });
  setField(w, element, 'decisionTableReferenceKey', null);
}

export const setDecisionKey = (w: Writer, element: DiagramElement, key: string | null) =>
  setField(w, element, 'decisionTableReferenceKey', key);

export function setConnector(w: Writer, element: DiagramElement, name: string | null, kind: 'java' | 'http' = 'java') {
  if (!name) {
    w.modeling.updateProperties(element, { 'flowable:delegateExpression': undefined });
    setField(w, element, 'connector', null);
    return;
  }
  if (kind === 'http') {
    w.modeling.updateProperties(element, { 'flowable:delegateExpression': '${httpConnector}' });
    setField(w, element, 'connector', name);
  } else {
    w.modeling.updateProperties(element, { 'flowable:delegateExpression': `\${${name}}` });
    setField(w, element, 'connector', null);
  }
}

export const setAgentTopic = (w: Writer, element: DiagramElement, topic: string | null) =>
  w.modeling.updateProperties(element, { 'flowable:topic': topic || undefined });

export const setExpression = (w: Writer, element: DiagramElement, expression: string | null) =>
  w.modeling.updateProperties(element, { 'flowable:expression': expression || undefined });

export function setOutMappings(w: Writer, element: DiagramElement, mappings: Mapping[]) {
  const values = mappings
    .filter((m) => m.source.trim())
    .map((m) => w.bpmnFactory.create('flowable:Out', { source: m.source.trim(), target: (m.target || m.source).trim() }));
  setExtensionValues(w, element, 'flowable:Out', values);
}

export function setMultiInstance(w: Writer, element: DiagramElement, mi: MultiInstance | null) {
  if (!mi) {
    w.modeling.updateProperties(element, { loopCharacteristics: undefined });
    return;
  }
  const lc = w.bpmnFactory.create('bpmn:MultiInstanceLoopCharacteristics', {
    isSequential: mi.sequential,
    'flowable:collection': mi.collection || undefined,
    'flowable:elementVariable': mi.elementVariable || undefined,
    completionCondition: mi.completionCondition ? w.bpmnFactory.create('bpmn:FormalExpression', { body: mi.completionCondition }) : undefined
  });
  w.modeling.updateProperties(element, { loopCharacteristics: lc });
}

export function setCondition(w: Writer, flow: DiagramElement, body: string | null) {
  const conditionExpression = body ? w.bpmnFactory.create('bpmn:FormalExpression', { body }) : undefined;
  w.modeling.updateProperties(flow, { conditionExpression });
}

/** Marks a path as the gateway's "otherwise" path (or clears it). */
export function setDefaultFlow(w: Writer, flow: DiagramElement, isDefault: boolean) {
  const gateway = flow.source;
  if (!gateway) return;
  const current = bo(gateway).default;
  if (isDefault) {
    w.modeling.updateProperties(gateway, { default: bo(flow) });
    setCondition(w, flow, null);
  } else if (current === bo(flow)) {
    w.modeling.updateProperties(gateway, { default: undefined });
  }
}

export function setTimerDuration(w: Writer, element: DiagramElement, iso: string | null) {
  let definition = timerDefinition(bo(element));
  if (!definition) {
    definition = w.bpmnFactory.create('bpmn:TimerEventDefinition');
    w.modeling.updateProperties(element, { eventDefinitions: [definition] });
  }
  const timeDuration = iso ? w.bpmnFactory.create('bpmn:FormalExpression', { body: iso }) : undefined;
  w.modeling.updateModdleProperties(element, definition, { timeDuration, timeDate: undefined, timeCycle: undefined });
}

/** Events that wait for a message: the bpmn:Message is created at definitions level when needed. */
export function setMessageName(w: Writer, element: DiagramElement, definitions: ModdleElement, name: string | null) {
  let definition = messageDefinition(bo(element));
  if (!name) {
    if (definition) w.modeling.updateModdleProperties(element, definition, { messageRef: undefined });
    return;
  }
  if (!definition) {
    definition = w.bpmnFactory.create('bpmn:MessageEventDefinition');
    w.modeling.updateProperties(element, { eventDefinitions: [definition] });
  }
  let message = (definitions.rootElements ?? []).find((r: ModdleElement) => is(r, 'bpmn:Message') && r.name === name);
  if (!message) {
    message = w.bpmnFactory.create('bpmn:Message', { name, id: `Message_${name.replace(/[^A-Za-z0-9_]/g, '_')}` });
    message.$parent = definitions;
    w.modeling.updateModdleProperties(element, definitions, { rootElements: [...definitions.rootElements, message] });
  }
  w.modeling.updateModdleProperties(element, definition, { messageRef: message });
}

/** Ends (or boundary events) with an error code; the bpmn:Error is created at definitions level when needed. */
export function setErrorCode(w: Writer, element: DiagramElement, definitions: ModdleElement, code: string | null) {
  let definition = errorDefinition(bo(element));
  if (!code) {
    if (definition) {
      w.modeling.updateProperties(element, { eventDefinitions: [] });
    }
    return;
  }
  if (!definition) {
    definition = w.bpmnFactory.create('bpmn:ErrorEventDefinition');
    w.modeling.updateProperties(element, { eventDefinitions: [definition] });
  }
  let error = (definitions.rootElements ?? []).find((r: ModdleElement) => is(r, 'bpmn:Error') && r.errorCode === code);
  if (!error) {
    error = w.bpmnFactory.create('bpmn:Error', { errorCode: code, name: code });
    error.$parent = definitions;
    w.modeling.updateModdleProperties(element, definitions, { rootElements: [...definitions.rootElements, error] });
  }
  w.modeling.updateModdleProperties(element, definition, { errorRef: error });
}
