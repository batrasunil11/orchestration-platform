// Palette entries in the platform's vocabulary: a Human task, a Rules task, a Connector, an AI agent
// task and a Call process, each created with the right Flowable settings already in place.
import type { DiagramElement } from '../services';

interface Palette {
  registerProvider(provider: unknown): void;
}
interface Create {
  start(event: Event, shape: DiagramElement): void;
}
interface ElementFactory {
  createShape(attrs: Record<string, unknown>): DiagramElement;
}
interface BpmnFactory {
  create(type: string, attrs?: Record<string, unknown>): unknown;
}

interface Entry {
  id: string;
  type: string;
  title: string;
  className?: string;
  html?: string;
  attrs: Record<string, unknown>;
}

const ENTRIES: Entry[] = [
  { id: 'platform-human-task', type: 'bpmn:UserTask', title: 'Human task: a person completes a form', className: 'bpmn-icon-user-task', attrs: { name: 'Human task' } },
  {
    id: 'platform-rules-task',
    type: 'bpmn:ServiceTask',
    title: 'Rules task: run a rules table',
    className: 'bpmn-icon-business-rule-task',
    attrs: { name: 'Rules task', 'flowable:type': 'dmn' }
  },
  {
    id: 'platform-connector',
    type: 'bpmn:ServiceTask',
    title: 'Connector: call another system',
    className: 'bpmn-icon-service-task',
    attrs: { name: 'Connector', 'flowable:delegateExpression': '${connector}' }
  },
  {
    id: 'platform-agent',
    type: 'bpmn:ServiceTask',
    title: 'AI agent task: hand the case to an agent',
    html: '<div class="entry platform-agent-entry" draggable="true">AI</div>',
    attrs: { name: 'AI agent task', 'flowable:type': 'external-worker' }
  },
  { id: 'platform-parallel', type: 'bpmn:ParallelGateway', title: 'Parallel gateway: do several things at the same time (use one to split, one to join)', className: 'bpmn-icon-gateway-parallel', attrs: { name: '' } },
  { id: 'platform-decision', type: 'bpmn:ExclusiveGateway', title: 'Decision: follow one path, by a condition', className: 'bpmn-icon-gateway-xor', attrs: { name: '' } },
  { id: 'platform-subprocess', type: 'bpmn:SubProcess', title: 'Group of steps (sub-process): draw steps inside it; repeat the group for each item of a list', className: 'bpmn-icon-subprocess-expanded', attrs: { name: 'Group of steps' } },
  { id: 'platform-call', type: 'bpmn:CallActivity', title: 'Call another process', className: 'bpmn-icon-call-activity', attrs: { name: 'Call process' } }
];

class PlatformPaletteProvider {
  static $inject = ['palette', 'create', 'elementFactory', 'bpmnFactory'];

  constructor(
    palette: Palette,
    private readonly create: Create,
    private readonly elementFactory: ElementFactory,
    private readonly bpmnFactory: BpmnFactory
  ) {
    palette.registerProvider(this);
  }

  getPaletteEntries() {
    const entries: Record<string, unknown> = { 'platform-separator': { group: 'platform', separator: true } };
    ENTRIES.forEach((entry) => {
      const start = (event: Event) => {
        const businessObject = this.bpmnFactory.create(entry.type, entry.attrs);
        const shape = this.elementFactory.createShape({ type: entry.type, businessObject, ...(entry.type === 'bpmn:SubProcess' ? { isExpanded: true } : {}) });
        this.create.start(event, shape);
      };
      entries[entry.id] = {
        group: 'platform',
        className: entry.className,
        html: entry.html,
        title: entry.title,
        action: { dragstart: start, click: start }
      };
    });
    return entries;
  }
}

export const platformPaletteModule = {
  __init__: ['platformPaletteProvider'],
  platformPaletteProvider: ['type', PlatformPaletteProvider]
};
