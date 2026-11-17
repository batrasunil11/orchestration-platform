// dmn-js ships no type definitions; this covers the small surface the UI uses.
declare module 'dmn-js/lib/Modeler' {
  interface DmnView {
    type: 'drd' | 'decisionTable' | 'literalExpression' | string;
    id: string;
    name?: string;
  }

  export default class DmnModeler {
    constructor(options: { container: HTMLElement; [key: string]: unknown });
    importXML(xml: string): Promise<{ warnings: unknown[] }>;
    saveXML(options?: { format?: boolean }): Promise<{ xml: string }>;
    getViews(): DmnView[];
    open(view: DmnView): Promise<unknown>;
    destroy(): void;
  }
}

declare module 'dmn-js/lib/NavigatedViewer' {
  interface DmnView {
    type: 'drd' | 'decisionTable' | 'literalExpression' | string;
    id: string;
    name?: string;
  }

  /** The viewer of the view that is open (the graph or one table); `get` reaches its services by name */
  interface ActiveViewer {
    get<T = unknown>(service: string): T;
  }

  export default class DmnViewer {
    constructor(options: { container: HTMLElement; [key: string]: unknown });
    importXML(xml: string): Promise<{ warnings: unknown[] }>;
    getViews(): DmnView[];
    open(view: DmnView): Promise<unknown>;
    getActiveViewer(): ActiveViewer | undefined;
    destroy(): void;
  }
}
