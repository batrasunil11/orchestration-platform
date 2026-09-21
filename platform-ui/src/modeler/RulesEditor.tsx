import { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import DmnModeler from 'dmn-js/lib/Modeler';
import 'dmn-js/dist/assets/diagram-js.css';
import 'dmn-js/dist/assets/dmn-js-shared.css';
import 'dmn-js/dist/assets/dmn-js-drd.css';
import 'dmn-js/dist/assets/dmn-js-decision-table.css';
import 'dmn-js/dist/assets/dmn-js-decision-table-controls.css';
import 'dmn-js/dist/assets/dmn-js-literal-expression.css';
import 'dmn-js/dist/assets/dmn-font/css/dmn-embedded.css';
import { EditorFrame } from './EditorFrame';
import { deployDecision } from '../api/engine';
import approvalAuthorityXml from '../../../usecases/credit-approval-routing/dmn/approval-authority.dmn?raw';

export function RulesEditor() {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<DmnModeler | null>(null);

  useEffect(() => {
    const instance = new DmnModeler({ container: container.current! });
    modeler.current = instance;
    instance.importXML(approvalAuthorityXml).then(() => {
      // Open the table itself rather than the (empty) requirements diagram
      const table = instance.getViews().find((view) => view.type === 'decisionTable');
      if (table) {
        instance.open(table);
      }
    });
    return () => instance.destroy();
  }, []);

  const deploy = async () => {
    const { xml } = await modeler.current!.saveXML({ format: true });
    return deployDecision('approval-authority.dmn', xml);
  };

  return (
    <EditorFrame
      title="Approval Authority Rules"
      hint="Each row is a rule, checked top to bottom. Change a threshold or rating, then deploy."
      onDeploy={deploy}
    >
      <Box ref={container} sx={{ height: '100%', overflow: 'auto' }} />
    </EditorFrame>
  );
}
