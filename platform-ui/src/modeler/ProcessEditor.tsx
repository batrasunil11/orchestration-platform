import { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import flowableModdle from './flowable-moddle.json';
import { EditorFrame } from './EditorFrame';
import { ModelPicker } from './ModelPicker';
import { deployProcess, latestSource } from '../api/models';
import { ALL_PROCESSES, type ProcessModel } from '../usecases/catalog';

export function ProcessEditor() {
  const container = useRef<HTMLDivElement>(null);
  const modeler = useRef<BpmnModeler | null>(null);
  const [model, setModel] = useState<ProcessModel>(ALL_PROCESSES[0]);

  useEffect(() => {
    const instance = new BpmnModeler({
      container: container.current!,
      // Teaches bpmn-js the flowable: attributes so they survive editing
      moddleExtensions: { flowable: flowableModdle }
    });
    modeler.current = instance;
    return () => instance.destroy();
  }, []);

  useEffect(() => {
    const instance = modeler.current!;
    let cancelled = false;
    // Reopen what was last deployed, or the use case's starting file
    latestSource('BPMN', model.key)
      .catch(() => null)
      .then((xml) => (cancelled ? null : instance.importXML(xml ?? model.xml)))
      .then((result) => {
        if (result) {
          (instance.get('canvas') as { zoom: (mode: string) => void }).zoom('fit-viewport');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [model]);

  const deploy = async () => {
    const { xml } = await modeler.current!.saveXML({ format: true });
    const deployed = await deployProcess(model.fileName, xml!);
    return `Deployed version ${deployed.version}. Running cases finish on their old version; new ones use this.`;
  };

  return (
    <EditorFrame
      title={model.name}
      hint={model.hint}
      onDeploy={deploy}
      actions={<ModelPicker label="Process" models={ALL_PROCESSES} value={model} onChange={setModel} />}
    >
      <Box ref={container} sx={{ height: '100%' }} />
    </EditorFrame>
  );
}
