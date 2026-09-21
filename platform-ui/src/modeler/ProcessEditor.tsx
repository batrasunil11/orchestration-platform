import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import flowableModdle from './flowable-moddle.json';
import { EditorFrame } from './EditorFrame';
import { deployProcess } from '../api/engine';
import creditApprovalXml from '../../../usecases/credit-approval-routing/bpmn/credit-approval.bpmn20.xml?raw';

export function ProcessEditor() {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<BpmnModeler | null>(null);

  useEffect(() => {
    const instance = new BpmnModeler({
      container: container.current!,
      // Teaches bpmn-js the flowable: attributes so they survive editing
      moddleExtensions: { flowable: flowableModdle }
    });
    modeler.current = instance;
    instance.importXML(creditApprovalXml).then(() => {
      (instance.get('canvas') as { zoom: (mode: string) => void }).zoom('fit-viewport');
    });
    return () => instance.destroy();
  }, []);

  const deploy = async () => {
    const { xml } = await modeler.current!.saveXML({ format: true });
    return deployProcess('credit-approval.bpmn20.xml', xml!);
  };

  return (
    <EditorFrame
      title="Credit Approval Routing"
      hint="Drag steps to change the process. Who approves is decided by the rules table, not the diagram."
      onDeploy={deploy}
    >
      <Box ref={container} sx={{ height: '100%' }} />
    </EditorFrame>
  );
}
