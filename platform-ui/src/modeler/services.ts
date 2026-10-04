// Typed access to the bpmn-js services the editor uses. bpmn-js ships partial types; these cover our surface.
import type BpmnModeler from 'bpmn-js/lib/Modeler';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ModdleElement = any;

export interface DiagramElement {
  id: string;
  type: string;
  businessObject: ModdleElement;
  labelTarget?: DiagramElement;
  source?: DiagramElement;
  target?: DiagramElement;
  incoming?: DiagramElement[];
  outgoing?: DiagramElement[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface Modeling {
  updateProperties(element: DiagramElement, properties: Record<string, unknown>): void;
  updateModdleProperties(element: DiagramElement, moddleElement: ModdleElement, properties: Record<string, unknown>): void;
}

export interface BpmnFactory {
  create(type: string, attrs?: Record<string, unknown>): ModdleElement;
}

export interface EventBus {
  on(events: string | string[], callback: (event: ModdleElement) => void): void;
  off(events: string | string[], callback: (event: ModdleElement) => void): void;
}

export interface ElementRegistry {
  get(id: string): DiagramElement | undefined;
  getAll(): DiagramElement[];
}

export interface Selection {
  select(element: DiagramElement | DiagramElement[] | null): void;
  get(): DiagramElement[];
}

export interface Canvas {
  getRootElement(): DiagramElement;
  zoom(mode: 'fit-viewport' | number): number;
  viewbox(box?: { x: number; y: number; width: number; height: number }): { x: number; y: number; width: number; height: number; scale: number };
  scrollToElement(element: DiagramElement | string, padding?: number): void;
}

export interface Overlays {
  add(element: DiagramElement | string, type: string, attrs: { position: Record<string, number>; html: string | HTMLElement }): string;
  remove(filter: string | { element?: DiagramElement | string; type?: string }): void;
}

export function service<T>(modeler: BpmnModeler, name: string): T {
  return (modeler as unknown as { get(name: string): unknown }).get(name) as T;
}

/** Editing services bundled for the helpers in elementModel.ts */
export interface Writer {
  modeling: Modeling;
  bpmnFactory: BpmnFactory;
}

export const writer = (modeler: BpmnModeler): Writer => ({
  modeling: service<Modeling>(modeler, 'modeling'),
  bpmnFactory: service<BpmnFactory>(modeler, 'bpmnFactory')
});
