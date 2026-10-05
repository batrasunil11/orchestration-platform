// Small badges on system steps ("Rules", "Connector", "AI agent") so a diagram reads correctly at a
// glance; Flowable expresses all of them as service tasks, which look identical otherwise.
import type BpmnModeler from 'bpmn-js/lib/Modeler';
import { is } from 'bpmn-js/lib/util/ModelUtil';
import { service, type DiagramElement, type ElementRegistry, type EventBus, type ModdleElement, type Overlays } from './services';
import { multiInstance, serviceKind } from './properties/elementModel';

const TYPE = 'platform-badge';

export function badgeText(element: DiagramElement): string | null {
  const b = element.businessObject;
  if (!b || element.labelTarget) return null;
  const repeat = multiInstance(b) ? `for each ${multiInstance(b)!.elementVariable || 'item'} · ` : '';
  const text = kindText(b);
  return repeat || text ? `${repeat}${text ?? ''}`.replace(/ · $/, '') : null;
}

function kindText(b: ModdleElement): string | null {
  if (is(b, 'bpmn:ServiceTask')) {
    switch (serviceKind(b)) {
      case 'rules':
        return 'Rules';
      case 'connector':
        return 'Connector';
      case 'agent':
        return 'AI agent';
      case 'expression':
        return 'Set data';
      default:
        return 'Configure';
    }
  }
  if (is(b, 'bpmn:CallActivity')) return 'Process';
  return null;
}

export function installBadges(modeler: BpmnModeler) {
  const overlays = service<Overlays>(modeler, 'overlays');
  const eventBus = service<EventBus>(modeler, 'eventBus');
  const registry = service<ElementRegistry>(modeler, 'elementRegistry');

  const refresh = (element: DiagramElement) => {
    overlays.remove({ element, type: TYPE });
    const text = badgeText(element);
    if (!text) return;
    const html = document.createElement('div');
    html.className = 'platform-badge';
    html.textContent = text;
    overlays.add(element, TYPE, { position: { top: -9, right: 6 }, html });
  };

  eventBus.on('import.done', () => registry.getAll().forEach(refresh));
  eventBus.on('elements.changed', (e: { elements: DiagramElement[] }) =>
    e.elements.forEach((el) => {
      if (registry.get(el.id)) refresh(el);
    })
  );
}
