// Checks a process before deployment and explains problems in business language. Works on the moddle
// tree (bpmn:Definitions) so it can run on saved XML as well as in the editor.
import { is } from 'bpmn-js/lib/util/ModelUtil';
import type { ModdleElement } from './services';
import {
  agentTopic,
  conditionBody,
  connectorName,
  decisionKey,
  isDefaultFlow,
  multiInstance,
  serviceKind,
  timerDefinition
} from './properties/elementModel';

export interface Problem {
  level: 'error' | 'warning';
  elementId: string;
  element: string;
  message: string;
}

export interface ValidationContext {
  decisionKeys: Set<string>;
  processKeys: Set<string>;
  connectorNames: Set<string>;
  agentTopics: Set<string>;
  formKeys: Set<string>;
}

const label = (e: ModdleElement) => (e.name ? `"${e.name}"` : e.id);

export function validateDefinitions(definitions: ModdleElement, ctx: ValidationContext): Problem[] {
  const problems: Problem[] = [];
  const processes = (definitions.rootElements ?? []).filter((r: ModdleElement) => is(r, 'bpmn:Process'));
  processes.forEach((process: ModdleElement) => validateContainer(process, process.id, ctx, problems));
  return problems.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

function validateContainer(container: ModdleElement, processKey: string, ctx: ValidationContext, problems: Problem[]) {
  const elements: ModdleElement[] = container.flowElements ?? [];
  const add = (level: Problem['level'], e: ModdleElement, message: string) =>
    problems.push({ level, elementId: e.id, element: label(e), message });

  const nodes = elements.filter((e) => is(e, 'bpmn:FlowNode'));
  if (!nodes.some((e) => is(e, 'bpmn:StartEvent'))) {
    add('error', container, `Process ${processKey} has no start event.`);
  }
  if (!nodes.some((e) => is(e, 'bpmn:EndEvent'))) {
    add('warning', container, `Process ${processKey} has no end event.`);
  }

  // Connectivity from the flows themselves: files without <incoming>/<outgoing> elements have empty
  // node.incoming/outgoing after parsing
  const flows = elements.filter((e) => is(e, 'bpmn:SequenceFlow'));
  const outgoingOf = (node: ModdleElement) => flows.filter((f) => f.sourceRef === node);
  const incomingOf = (node: ModdleElement) => flows.filter((f) => f.targetRef === node);

  nodes.forEach((node) => {
    const incoming = incomingOf(node);
    const outgoing = outgoingOf(node);
    if (!is(node, 'bpmn:StartEvent') && !is(node, 'bpmn:BoundaryEvent') && incoming.length === 0) {
      add('warning', node, `${label(node)}: nothing leads to this step.`);
    }
    if (!is(node, 'bpmn:EndEvent') && outgoing.length === 0) {
      add('error', node, `${label(node)}: this step leads nowhere.`);
    }

    if (is(node, 'bpmn:UserTask')) {
      const formKey = node.get('flowable:formKey');
      if (!formKey) add('error', node, `${label(node)}: choose the form people fill in.`);
      else if (ctx.formKeys.size && !ctx.formKeys.has(formKey)) add('warning', node, `${label(node)}: form "${formKey}" is not known to the platform.`);
      if (!node.get('flowable:candidateGroups') && !node.get('flowable:assignee') && !node.get('flowable:candidateUsers')) {
        add('error', node, `${label(node)}: choose the queue (group) this task goes to.`);
      }
    }

    if (is(node, 'bpmn:ServiceTask')) {
      switch (serviceKind(node)) {
        case 'rules': {
          const key = decisionKey(node);
          if (!key) add('error', node, `${label(node)}: choose the rules table to run.`);
          else if (!ctx.decisionKeys.has(key)) add('error', node, `${label(node)}: rules table "${key}" is not deployed.`);
          break;
        }
        case 'connector': {
          const name = connectorName(node);
          if (!name) add('error', node, `${label(node)}: choose the connector to call.`);
          else if (!ctx.connectorNames.has(name)) add('error', node, `${label(node)}: connector "${name}" does not exist in this environment.`);
          break;
        }
        case 'agent': {
          const topic = agentTopic(node);
          if (!topic) add('error', node, `${label(node)}: choose the AI agent.`);
          else if (!ctx.agentTopics.has(topic)) add('warning', node, `${label(node)}: no agent is registered for topic "${topic}".`);
          const hasTimer = (container.flowElements ?? []).some(
            (e: ModdleElement) => is(e, 'bpmn:BoundaryEvent') && e.attachedToRef === node && timerDefinition(e)
          );
          if (!hasTimer) add('warning', node, `${label(node)}: add a timer so a person takes over when the agent does not answer.`);
          break;
        }
        case 'expression':
          if (!node.get('flowable:expression')) add('error', node, `${label(node)}: the expression is empty.`);
          break;
        default:
          add('error', node, `${label(node)}: choose what this step does (rules, connector, AI agent or set data).`);
      }
    }

    const mi = multiInstance(node);
    if (mi) {
      if (!mi.collection) add('error', node, `${label(node)}: repeated for each item, but the list (case data field) is not chosen.`);
      if (!mi.elementVariable) add('error', node, `${label(node)}: repeated for each item, but the items have no name.`);
    }

    if (is(node, 'bpmn:CallActivity')) {
      const called = node.calledElement;
      if (!called) add('error', node, `${label(node)}: choose the process to call.`);
      else if (!ctx.processKeys.has(called)) add('error', node, `${label(node)}: process "${called}" is not deployed.`);
    }

    if (is(node, 'bpmn:ExclusiveGateway') && outgoing.length > 1) {
      if (!node.name) add('warning', node, `${node.id}: give this decision a name (a question works well).`);
      outgoing.forEach((flow: ModdleElement) => {
        if (!conditionBody(flow) && !isDefaultFlow(flow)) {
          add('error', flow, `Path ${label(flow)} out of ${label(node)} needs a condition or must be the "otherwise" path.`);
        }
      });
      if (!node.default) add('warning', node, `${label(node)}: no "otherwise" path; the case will fail if no condition matches.`);
    }

    if ((is(node, 'bpmn:BoundaryEvent') || is(node, 'bpmn:IntermediateCatchEvent') || is(node, 'bpmn:StartEvent')) && timerDefinition(node)) {
      const timer = timerDefinition(node);
      if (!timer.timeDuration?.body && !timer.timeDate?.body && !timer.timeCycle?.body) {
        add('error', node, `${label(node)}: set how long the timer waits.`);
      }
    }

    // A parallel join waits for a token on every incoming path. A path that only exists when another step fails
    // (it starts at a boundary event) never delivers one in a normal run, so the case would wait for ever.
    if (is(node, 'bpmn:ParallelGateway') && incoming.length > 1) {
      incoming.forEach((flow: ModdleElement) => {
        const from = flow.sourceRef;
        const startsAtBoundary = from && (is(from, 'bpmn:BoundaryEvent') || incomingOf(from).some((f: ModdleElement) => is(f.sourceRef, 'bpmn:BoundaryEvent')));
        if (startsAtBoundary) {
          add('warning', node, `${label(node)}: this join waits for every incoming path, but the path from ${label(from)} only runs when a step fails, so a normal case would wait for ever. Merge the failure path into the step's own path with a Decision (X) gateway first.`);
        }
      });
    }

    if (is(node, 'bpmn:SubProcess')) {
      validateContainer(node, processKey, ctx, problems);
    }
  });
}
