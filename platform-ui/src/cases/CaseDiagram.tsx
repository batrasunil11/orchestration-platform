// Read-only diagram of a case's process with the steps already done and the current steps highlighted
import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import NavigatedViewer from 'bpmn-js/lib/NavigatedViewer';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import './cases.css';

interface CaseDiagramProps {
  xml: string | null;
  done: string[];
  current: string[];
  height?: number;
}

interface Canvas {
  zoom(mode: 'fit-viewport'): number;
  addMarker(id: string, marker: string): void;
}
interface ElementRegistry {
  get(id: string): unknown;
}

export function CaseDiagram({ xml, done, current, height = 320 }: CaseDiagramProps) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<NavigatedViewer | null>(null);

  useEffect(() => {
    const instance = new NavigatedViewer({ container: container.current! });
    viewer.current = instance;
    return () => instance.destroy();
  }, []);

  useEffect(() => {
    const instance = viewer.current;
    if (!instance || !xml) return;
    let cancelled = false;
    instance.importXML(xml).then(() => {
      if (cancelled) return;
      const canvas = instance.get('canvas') as Canvas;
      const registry = instance.get('elementRegistry') as ElementRegistry;
      const mark = (ids: string[], marker: string) => ids.forEach((id) => registry.get(id) && canvas.addMarker(id, marker));
      mark(done, 'step-done');
      mark(current, 'step-current');
      canvas.zoom('fit-viewport');
    });
    return () => {
      cancelled = true;
    };
  }, [xml, done, current]);

  return <Box ref={container} sx={{ height, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: '#fff' }} data-testid="case-diagram" />;
}
