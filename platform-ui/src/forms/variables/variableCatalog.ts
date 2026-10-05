// The variable catalogue of a process: every case variable the models say exists, where it comes from
// (a form, a rules table, a connector, an AI agent, a "set case data" step, a sub-process), what type it
// has, and which steps can already see it. Derived from the BPMN, the forms, the rules tables and the
// connector / agent catalogue without running anything. Pure, so it is unit-tested on the demo models.
import { BpmnModdle } from 'bpmn-moddle';
import flowableModdle from '../../modeler/flowable-moddle.json';
import { agentTopic, connectorName, decisionKey, outMappings, parseSetVariable, serviceKind } from '../../modeler/properties/elementModel';
import { parseSetData, setDataReads } from '../../modeler/properties/setData';
import type { ModdleElement } from '../../modeler/services';
import type { FormDefinition } from '../../usecases/catalog';
import { referencedVariables } from '@orchestration/forms';
import { rulesOf } from '@orchestration/forms';
import { layoutOf, type LayoutBlock } from '@orchestration/forms';
import { type AgentInfo, type ConnectorInfo } from '@orchestration/client';

export type VariableType = 'text' | 'number' | 'yesNo' | 'date' | 'list' | 'table' | 'object' | 'unknown';

export type SourceKind = 'startForm' | 'taskForm' | 'rules' | 'connector' | 'agent' | 'setValue' | 'listener' | 'subProcess' | 'parent' | 'engine';

export const SOURCE_LABELS: Record<SourceKind, string> = {
  startForm: 'Start form',
  taskForm: 'Task form',
  rules: 'Rules table',
  connector: 'Connector',
  agent: 'AI agent',
  setValue: 'Set case data',
  listener: 'Set case data',
  subProcess: 'Sub-process',
  parent: 'Passed in by',
  engine: 'Engine'
};

export interface VariableSource {
  kind: SourceKind;
  /** Element that writes it (empty for the process start) */
  elementId: string;
  /** Business name of the step, form, table, connector or agent */
  step: string;
  type?: VariableType;
}

export interface VariableReader {
  elementId: string;
  step: string;
  /** form: the form shows or edits it; condition: a path or rule depends on it; input: a sub-process or connector reads it */
  how: 'form' | 'condition' | 'input';
}

export interface VariableInfo {
  name: string;
  type: VariableType;
  sources: VariableSource[];
  readBy: VariableReader[];
}

export interface StepInfo {
  id: string;
  name: string;
  /** bpmn type without the prefix: UserTask, ServiceTask, StartEvent, ... */
  type: string;
  formKey?: string;
}

/** A step that cannot work with the case data it will have */
export interface CatalogProblem {
  elementId: string;
  step: string;
  message: string;
}

export interface ProcessCatalog {
  processKey: string;
  /** Rules tasks whose table needs data that nothing earlier in the process provides */
  problems: CatalogProblem[];
  processName: string;
  variables: VariableInfo[];
  steps: StepInfo[];
  /** Variables set on some path before a step runs, by element id */
  availableAt: Record<string, string[]>;
}

export interface CatalogInputs {
  processes: { key: string; name: string; xml: string }[];
  forms: FormDefinition[];
  decisions: { key: string; xml: string }[];
  connectors: ConnectorInfo[];
  agents: AgentInfo[];
}

// ---- helpers over forms and tables --------------------------------------------------------------------

/** Type of a JSON Schema property as the catalogue names it */
export function schemaType(property: Record<string, unknown> | undefined): VariableType {
  if (!property) return 'unknown';
  const t = property.type;
  if (t === 'string') return property.format === 'date' || property.format === 'date-time' ? 'date' : 'text';
  if (t === 'number' || t === 'integer') return 'number';
  if (t === 'boolean') return 'yesNo';
  if (t === 'array') {
    const items = property.items as Record<string, unknown> | undefined;
    return items?.type === 'object' ? 'table' : 'list';
  }
  if (t === 'object') return 'object';
  return 'unknown';
}

/** Fields a form writes: name and type (including fields shown under a condition) */
export function formFields(form: FormDefinition): { name: string; type: VariableType }[] {
  const schema = form.schema as Record<string, unknown>;
  const out: { name: string; type: VariableType }[] = [];
  const add = (props: Record<string, Record<string, unknown>> | undefined) => Object.entries(props ?? {}).forEach(([name, p]) => out.push({ name, type: schemaType(p) }));
  add(schema.properties as Record<string, Record<string, unknown>> | undefined);
  ((schema.allOf as { then?: { properties?: Record<string, Record<string, unknown>> } }[] | undefined) ?? []).forEach((b) => add(b.then?.properties));
  return out;
}

/** Variables a form reads without writing them: case details, read-only values, text, rules */
export function formReads(form: FormDefinition): string[] {
  const names = new Set<string>(form.context ?? []);
  const own = new Set(formFields(form).map((f) => f.name));
  const ui = (form.uiSchema ?? {}) as Record<string, unknown>;
  own.forEach((name) => Object.values(rulesOf(ui, name) ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v))));
  const walk = (blocks: LayoutBlock[]) =>
    blocks.forEach((b) => {
      if ('row' in b) {
        b.row.forEach((c) => {
          if ('display' in c) names.add(c.display);
          if ('caseDetails' in c) c.caseDetails.forEach((v) => names.add(v));
          if ('text' in c) for (const m of c.text.matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)) names.add(m[1]);
          if ('callout' in c) {
            for (const m of c.callout.matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)) names.add(m[1]);
            Object.values(c.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
          }
          if ('rules' in c && 'display' in c) Object.values(c.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
          if ('link' in c || 'action' in c) {
            for (const m of `${c.href ?? ''} ${'link' in c ? c.link : ''}`.matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)) names.add(m[1]);
            if ('action' in c) {
              Object.values(c.params ?? {}).forEach((v) => names.add(v.split('.')[0]));
              if (c.query) names.add(c.query.split('.')[0]);
              if (c.variable) names.add(c.variable.split('.')[0]);
            }
            Object.values(c.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
          }
        });
      } else if ('section' in b) {
        Object.values(b.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
        walk(b.blocks);
      } else {
        b.tabs.forEach((t) => {
          Object.values(t.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
          walk(t.blocks);
        });
      }
    });
  const layout = layoutOf(ui);
  if (layout) walk(layout.blocks);
  own.forEach((n) => names.delete(n));
  return [...names];
}

/** Output columns of a rules table, from its DMN XML */
export function decisionOutputs(xml: string): { name: string; type: VariableType }[] {
  const out: { name: string; type: VariableType }[] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?output\b([^>]*)>/g)) {
    const attrs = m[1];
    const name = /\bname="([^"]+)"/.exec(attrs)?.[1];
    if (!name) continue;
    const typeRef = (/\btypeRef="([^"]+)"/.exec(attrs)?.[1] ?? '').toLowerCase();
    out.push({ name, type: typeRef === 'boolean' ? 'yesNo' : ['number', 'integer', 'long', 'double'].includes(typeRef) ? 'number' : typeRef === 'date' ? 'date' : typeRef ? 'text' : 'unknown' });
  }
  return out;
}

/** Case data a rules table reads: the first name of each input expression (`counterparty.country` reads `counterparty`) */
export function decisionInputs(xml: string): string[] {
  const names = new Set<string>();
  for (const m of xml.matchAll(/<(?:\w+:)?inputExpression\b[^>]*>\s*<(?:\w+:)?text>([^<]*)<\/(?:\w+:)?text>/g)) {
    const text = m[1].trim().replace(/&amp;/g, '&');
    const first = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text)?.[0];
    // Only plain names and paths: an expression with calls or operators is not a single variable
    if (first && /^[A-Za-z_][A-Za-z0-9_.]*$/.test(text)) names.add(first);
  }
  return [...names];
}

/** Words in a ${...} expression that are not case data: keywords, the execution, the engine's helpers and counters */
export const JUEL_BUILTINS = new Set(['true', 'false', 'null', 'execution', 'empty', 'not', 'and', 'or', 'div', 'mod', 'eq', 'ne', 'lt', 'gt', 'le', 'ge', 'instanceof', 'dates', 'text', 'lists', 'initiator', 'loopCounter', 'nrOfInstances', 'nrOfCompletedInstances', 'nrOfActiveInstances']);

/** Variables an engine expression (JUEL) refers to, best effort */
export function juelVariables(expression: string | undefined): string[] {
  if (!expression) return [];
  const names = new Set<string>();
  const body = expression.replace(/'[^']*'|"[^"]*"/g, '""');
  for (const m of body.matchAll(/\$\{([^}]*)\}/g)) {
    for (const id of m[1].matchAll(/(?<![\w.])([A-Za-z_][\w]*)(\s*\()?/g)) {
      if (id[2] || JUEL_BUILTINS.has(id[1])) continue;
      names.add(id[1]);
    }
  }
  return [...names];
}

const literalType = (literal: string): VariableType => (/^-?\d/.test(literal) ? 'number' : literal === 'true' || literal === 'false' ? 'yesNo' : 'text');

/** Any setVariable call in an expression, including ones whose value is itself an expression */
function setVariableName(expression: string | undefined): { name: string; type: VariableType; reads: string[] } | null {
  const kind = parseSetData(expression);
  if (kind && kind.kind !== 'expression' && kind.name) {
    const type: VariableType = kind.kind === 'value' ? literalType(kind.value ?? '') : kind.kind === 'reference' || kind.kind === 'join' ? 'text' : kind.kind === 'today' ? 'date' : kind.kind === 'now' ? 'date' : kind.kind === 'append' ? 'list' : 'unknown';
    return { name: kind.name, type, reads: setDataReads(kind) };
  }
  const simple = parseSetVariable(expression);
  if (simple) return { name: simple.name, type: simple.reference ? 'unknown' : literalType(simple.value), reads: simple.reference ? [simple.value] : [] };
  const m = /execution\.setVariable\(\s*['"](\w+)['"]\s*,([\s\S]*)\)\s*\}?\s*$/.exec(expression ?? '');
  if (!m) return null;
  const value = m[2].trim();
  const type: VariableType = /^['"]/.test(value) || /\.concat\(|\.toUpperCase\(|\.substring\(/.test(value) ? 'text' : /^-?\d/.test(value) ? 'number' : 'unknown';
  return { name: m[1], type, reads: juelVariables(`\${${value}}`) };
}

// ---- the scan -----------------------------------------------------------------------------------------

interface Node {
  el: ModdleElement;
  writes: { name: string; type: VariableType; kind: SourceKind; step: string }[];
  reads: { name: string; how: VariableReader['how'] }[];
  /** A rules task: the table and the case data its input columns read */
  rules?: { key: string; needs: string[] };
  /** Repeated for each item of a list: the list it reads and the names available inside */
  repeat?: { collection: string; inside: string[] };
}

const typeName = (el: ModdleElement): string => String(el.$type ?? '').replace(/^bpmn:/, '');
const is = (el: ModdleElement, type: string) => typeName(el) === type;
const nameOf = (el: ModdleElement) => (el.name as string | undefined) || (el.id as string);

function scanProcess(process: ModdleElement, inputs: CatalogInputs): Scan {
  const formsByKey = new Map(inputs.forms.map((f) => [f.key, f]));
  const decisionsByKey = new Map(inputs.decisions.map((d) => [d.key, d.xml]));
  const connectorsByName = new Map(inputs.connectors.map((c) => [c.name, c]));
  const agentsByTopic = new Map(inputs.agents.map((a) => [a.topic, a]));

  const nodes = new Map<string, Node>();
  const edges = new Map<string, Set<string>>();
  const addEdge = (from: string, to: string) => {
    if (!edges.has(from)) edges.set(from, new Set());
    edges.get(from)!.add(to);
  };
  const startNodes: string[] = [];

  const formWrites = (form: FormDefinition, kind: SourceKind, step: string) => formFields(form).map((f) => ({ ...f, kind, step }));
  const formReadsOf = (form: FormDefinition): Node['reads'] => formReads(form).map((name) => ({ name, how: 'form' as const }));

  const listenerWrites = (el: ModdleElement, step: string) =>
    ((el.extensionElements?.values ?? []) as ModdleElement[])
      .filter((v) => v.$type === 'flowable:ExecutionListener')
      .map((l) => setVariableName(l.expression ?? l.get?.('expression')))
      .filter((s): s is NonNullable<typeof s> => s !== null)
      .map((s) => ({ name: s.name, type: s.type, kind: 'listener' as SourceKind, step }));

  const visit = (container: ModdleElement, parentId: string | null) => {
    const elements: ModdleElement[] = container.flowElements ?? [];
    elements.forEach((el) => {
      if (is(el, 'SequenceFlow')) {
        if (el.sourceRef?.id && el.targetRef?.id) addEdge(el.sourceRef.id, el.targetRef.id);
        return;
      }
      if (!el.id) return;
      const node: Node = { el, writes: [], reads: [] };
      const step = nameOf(el);
      const lc = el.loopCharacteristics;
      if (lc && typeName(lc) === 'MultiInstanceLoopCharacteristics') {
        const collection = (lc.get?.('flowable:collection') as string | undefined) ?? '';
        const item = (lc.get?.('flowable:elementVariable') as string | undefined) || 'item';
        node.repeat = { collection, inside: [item, 'loopCounter', 'nrOfInstances', 'nrOfCompletedInstances', 'nrOfActiveInstances'] };
        if (collection) node.reads.push({ name: collection.split('.')[0], how: 'input' });
      }
      const formKey = el.get?.('flowable:formKey') as string | undefined;

      if (is(el, 'StartEvent')) {
        if (!parentId) startNodes.push(el.id);
        if (formKey && formsByKey.has(formKey)) {
          node.writes.push(...formWrites(formsByKey.get(formKey)!, 'startForm', formsByKey.get(formKey)!.title));
        }
        const initiator = el.get?.('flowable:initiator') as string | undefined;
        if (initiator) node.writes.push({ name: initiator, type: 'text', kind: 'engine', step: 'Who started the case' });
      }
      if (is(el, 'UserTask') && formKey && formsByKey.has(formKey)) {
        const form = formsByKey.get(formKey)!;
        node.writes.push(...formWrites(form, 'taskForm', step));
        node.reads.push(...formReadsOf(form));
      }
      if (is(el, 'ServiceTask')) {
        const kind = serviceKind(el);
        if (kind === 'rules') {
          const key = decisionKey(el);
          const xml = key ? decisionsByKey.get(key) : undefined;
          if (xml) node.writes.push(...decisionOutputs(xml).map((o) => ({ ...o, kind: 'rules' as SourceKind, step: `${step} (${key})` })));
          if (xml && key) {
            const needs = decisionInputs(xml);
            node.rules = { key, needs };
            needs.forEach((name) => node.reads.push({ name, how: 'input' }));
          }
        } else if (kind === 'connector') {
          const name = connectorName(el);
          const connector = name ? connectorsByName.get(name) : undefined;
          if (connector) {
            node.writes.push(...connector.writes.map((w) => ({ name: w, type: 'unknown' as VariableType, kind: 'connector' as SourceKind, step: step === connector.label ? step : `${step} (${connector.label})` })));
            node.reads.push(...connector.reads.map((r) => ({ name: r, how: 'input' as const })));
          }
        } else if (kind === 'agent') {
          const topic = agentTopic(el);
          const agent = topic ? agentsByTopic.get(topic) : undefined;
          if (agent) {
            node.writes.push(...agent.writes.map((w) => ({ name: w, type: 'unknown' as VariableType, kind: 'agent' as SourceKind, step: step === agent.label ? step : `${step} (${agent.label})` })));
            node.reads.push(...agent.reads.map((r) => ({ name: r, how: 'input' as const })));
          }
        } else if (kind === 'expression') {
          const set = setVariableName(el.get?.('flowable:expression'));
          if (set) {
            node.writes.push({ name: set.name, type: set.type, kind: 'setValue', step });
            set.reads.forEach((name) => node.reads.push({ name, how: 'input' }));
          }
        }
      }
      if (is(el, 'CallActivity')) {
        outMappings(el).forEach((m) => m.target && node.writes.push({ name: m.target, type: 'unknown', kind: 'subProcess', step: `${step} (${el.calledElement ?? 'sub-process'})` }));
        ((el.extensionElements?.values ?? []) as ModdleElement[]).filter((v) => v.$type === 'flowable:In').forEach((m) => m.source && node.reads.push({ name: m.source, how: 'input' }));
      }
      node.writes.push(...listenerWrites(el, step));
      // Expressions on the element itself read variables (queues, priorities, due dates)
      ['flowable:candidateGroups', 'flowable:assignee', 'flowable:priority', 'flowable:dueDate'].forEach((attr) => juelVariables(el.get?.(attr)).forEach((name) => node.reads.push({ name, how: 'condition' })));
      nodes.set(el.id, node);

      if (is(el, 'BoundaryEvent') && el.attachedToRef?.id) addEdge(el.attachedToRef.id, el.id);
      if (is(el, 'SubProcess')) {
        visit(el, el.id);
        (el.flowElements ?? []).forEach((child: ModdleElement) => {
          if (is(child, 'StartEvent')) addEdge(el.id, child.id);
          if (is(child, 'EndEvent')) addEdge(child.id, el.id);
        });
      }
    });
    // Path conditions read variables
    elements.filter((el) => is(el, 'SequenceFlow')).forEach((flow) => {
      const source = flow.sourceRef?.id ? nodes.get(flow.sourceRef.id) : undefined;
      if (source) juelVariables(flow.conditionExpression?.body).forEach((name) => source.reads.push({ name, how: 'condition' }));
    });
  };
  visit(process, null);
  return { process, nodes, edges, startNodes, startForms: inputs.forms.filter((f) => f.processKey === process.id) };
}

interface Scan {
  process: ModdleElement;
  nodes: Map<string, Node>;
  edges: Map<string, Set<string>>;
  startNodes: string[];
  startForms: FormDefinition[];
}

/** A variable a case has from its start because the calling process passed it in */
interface Inherited {
  name: string;
  type: VariableType;
  from: string;
}

function finish(scan: Scan, processName: string, inherited: Inherited[]): ProcessCatalog {
  const { process, nodes, edges, startNodes, startForms } = scan;
  const atStart = new Set<string>();
  const sources = new Map<string, VariableInfo>();
  const record = (name: string, type: VariableType, source: VariableSource) => {
    const info = sources.get(name) ?? { name, type: 'unknown', sources: [], readBy: [] };
    if (!info.sources.some((s) => s.elementId === source.elementId && s.kind === source.kind)) info.sources.push(source);
    if (info.type === 'unknown' && type !== 'unknown') info.type = type;
    sources.set(name, info);
  };
  startForms.forEach((form) =>
    formFields(form).forEach((f) => {
      atStart.add(f.name);
      record(f.name, f.type, { kind: 'startForm', elementId: '', step: form.title, type: f.type });
    })
  );
  inherited.forEach((v) => {
    atStart.add(v.name);
    record(v.name, v.type, { kind: 'parent', elementId: '', step: v.from, type: v.type });
  });
  nodes.forEach((node, id) => node.writes.forEach((w) => record(w.name, w.type, { kind: w.kind, elementId: id, step: w.step, type: w.type })));

  // What is available at each step: everything written on some path before it (a fixed point over the flow graph)
  const writesOf = (id: string) => (nodes.get(id)?.writes ?? []).map((w) => w.name);
  const available = new Map<string, Set<string>>();
  nodes.forEach((_, id) => available.set(id, new Set()));
  startNodes.forEach((id) => available.set(id, new Set(atStart)));
  const preds = new Map<string, string[]>();
  edges.forEach((targets, from) => targets.forEach((to) => preds.set(to, [...(preds.get(to) ?? []), from])));
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 1000) {
    changed = false;
    nodes.forEach((_, id) => {
      const set = available.get(id)!;
      const before = set.size;
      (preds.get(id) ?? []).forEach((p) => {
        available.get(p)?.forEach((v) => set.add(v));
        writesOf(p).forEach((v) => set.add(v));
      });
      if (set.size !== before) changed = true;
    });
  }
  // Inside a repeated step the current item (and the counters) exist
  nodes.forEach((node, id) => node.repeat?.inside.forEach((v) => available.get(id)!.add(v)));
  // A step inside a sub-process also sees what the sub-process itself saw
  nodes.forEach((node, id) => {
    const parent = node.el.$parent;
    if (parent && is(parent, 'SubProcess') && available.has(parent.id)) available.get(parent.id)!.forEach((v) => available.get(id)!.add(v));
  });
  nodes.forEach((node, id) => {
    if (node.repeat) {
      const item = node.repeat.inside[0];
      record(item, 'unknown', { kind: 'engine', elementId: id, step: `Each item of ${node.repeat.collection || 'the list'} (${nameOf(node.el)})` });
    }
  });

  nodes.forEach((node, id) =>
    node.reads.forEach((r) => {
      const info = sources.get(r.name) ?? { name: r.name, type: 'unknown', sources: [], readBy: [] };
      if (!info.readBy.some((x) => x.elementId === id && x.how === r.how)) info.readBy.push({ elementId: id, step: nameOf(node.el), how: r.how });
      sources.set(r.name, info);
    })
  );

  const availableAt: Record<string, string[]> = {};
  available.forEach((set, id) => (availableAt[id] = [...set].sort()));
  const problems: CatalogProblem[] = [];
  nodes.forEach((node, id) => {
    if (node.repeat?.collection && !available.get(id)?.has(node.repeat.collection.split('.')[0])) {
      problems.push({ elementId: id, step: nameOf(node.el), message: `"${nameOf(node.el)}" repeats for each item of ${node.repeat.collection}, but nothing earlier in this process provides that list.` });
    }
    // A condition, queue, priority or due date that reads a field nothing in the process ever sets
    const unknownReads = [...new Set(node.reads.filter((r) => r.how === 'condition').map((r) => r.name.split('.')[0]))].filter((name) => !(sources.get(name)?.sources.length) && !JUEL_BUILTINS.has(name));
    if (unknownReads.length) {
      problems.push({ elementId: id, step: nameOf(node.el), message: `"${nameOf(node.el)}" uses ${unknownReads.join(', ')} in a condition, queue, priority or due date, but nothing in this process sets ${unknownReads.length > 1 ? 'them' : 'it'}. Check the spelling against the Data panel.` });
    }
    const missing = (node.rules?.needs ?? []).filter((name) => !available.get(id)?.has(name));
    if (node.rules && missing.length) {
      const step = nameOf(node.el);
      problems.push({
        elementId: id,
        step,
        message: `Rules table "${node.rules.key}" reads ${missing.join(', ')}, but nothing earlier in this process provides ${missing.length > 1 ? 'them' : 'it'} (start form, earlier rules, connectors). Is this the right table?`
      });
    }
  });
  return {
    processKey: process.id,
    problems,
    processName,
    variables: [...sources.values()].sort((a, b) => a.name.localeCompare(b.name)),
    steps: [...nodes.values()].map((n) => {
      const formKey = n.el.get?.('flowable:formKey') as string | undefined;
      return { id: n.el.id as string, name: nameOf(n.el), type: typeName(n.el), ...(formKey ? { formKey } : {}) };
    }),
    availableAt
  };
}

/** Builds the catalogue of every process given; sub-processes inherit what their callers pass in */
export async function buildCatalog(inputs: CatalogInputs): Promise<Map<string, ProcessCatalog>> {
  const moddle = new BpmnModdle({ flowable: flowableModdle });
  const scans = new Map<string, { scan: Scan; name: string }>();
  for (const p of inputs.processes) {
    try {
      const { rootElement } = await moddle.fromXML(p.xml);
      (rootElement.rootElements ?? [])
        .filter((r: ModdleElement) => is(r, 'Process'))
        .forEach((process: ModdleElement) => scans.set(process.id, { scan: scanProcess(process, inputs), name: p.name || process.name || process.id }));
    } catch {
      // a process that cannot be parsed has no catalogue
    }
  }
  let out = new Map<string, ProcessCatalog>();
  scans.forEach(({ scan, name }, key) => out.set(key, finish(scan, name, [])));
  // Call activities hand variables to the process they call: all of them with inheritVariables, else the "in" mappings
  for (let round = 0; round < 5; round++) {
    const next = new Map<string, ProcessCatalog>();
    let changed = false;
    scans.forEach(({ scan, name }, key) => {
      const inherited: Inherited[] = [];
      scans.forEach(({ scan: caller, name: callerName }, callerKey) => {
        caller.nodes.forEach((node, id) => {
          if (!is(node.el, 'CallActivity') || node.el.calledElement !== key) return;
          const callerCatalog = out.get(callerKey);
          const types = new Map((callerCatalog?.variables ?? []).map((v) => [v.name, v.type]));
          const from = `${callerName} · ${nameOf(node.el)}`;
          if (String(node.el.get?.('flowable:inheritVariables')) === 'true') {
            (callerCatalog?.availableAt[id] ?? []).forEach((v) => inherited.push({ name: v, type: types.get(v) ?? 'unknown', from }));
          }
          ((node.el.extensionElements?.values ?? []) as ModdleElement[]).filter((v) => v.$type === 'flowable:In').forEach((m) => m.target && inherited.push({ name: m.target, type: types.get(m.source) ?? 'unknown', from }));
        });
      });
      const catalog = finish(scan, name, inherited);
      if (JSON.stringify(catalog.availableAt) !== JSON.stringify(out.get(key)?.availableAt)) changed = true;
      next.set(key, catalog);
    });
    out = next;
    if (!changed) break;
  }
  return out;
}

/** Where a form is used: as the start form of a process, or by user tasks */
export interface FormUsage {
  processKey: string;
  processName: string;
  /** null for a start form */
  elementId: string | null;
  step: string;
}

export function usagesOf(formKey: string, catalogs: Map<string, ProcessCatalog>, forms: FormDefinition[]): FormUsage[] {
  const out: FormUsage[] = [];
  const form = forms.find((f) => f.key === formKey);
  catalogs.forEach((c) => {
    if (form?.processKey === c.processKey) out.push({ processKey: c.processKey, processName: c.processName, elementId: null, step: 'Start of the case' });
    c.steps.filter((s) => s.formKey === formKey).forEach((s) => out.push({ processKey: c.processKey, processName: c.processName, elementId: s.id, step: s.name }));
  });
  return out;
}
