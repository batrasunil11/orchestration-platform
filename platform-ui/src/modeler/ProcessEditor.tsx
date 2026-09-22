import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import './editor.css';
import flowableModdle from './flowable-moddle.json';
import { EditorFrame } from './EditorFrame';
import { ModelPicker } from './ModelPicker';
import { deployProcess, latestSource, listModels } from '../api/models';
import { listAgents, listConnectors } from '../api/catalog';
import { ALL_DECISIONS, ALL_FORMS, ALL_PROCESSES, type ProcessModel } from '../usecases/catalog';
import { ALL_GROUPS } from '../personas';
import { PropertiesPanel, type EditorCatalog } from './properties/PropertiesPanel';
import { platformPaletteModule } from './palette/platformPalette';
import { installBadges } from './badges';
import { validateDefinitions, type Problem, type ValidationContext } from './validate';
import { service, type Canvas, type ElementRegistry, type EventBus, type Selection } from './services';

interface ProcessEditorProps {
  /** Called when the analyst asks to open a rules table from a rules task */
  onOpenDecision?: (key: string) => void;
}

const LOCAL_CATALOG: EditorCatalog = {
  connectors: [],
  agents: [],
  decisions: ALL_DECISIONS.map((d) => ({ key: d.key, name: d.name })),
  processes: ALL_PROCESSES.map((p) => ({ key: p.key, name: p.name })),
  forms: ALL_FORMS.map((f) => ({ key: f.key, title: f.title })),
  groups: ALL_GROUPS
};

const contextFrom = (catalog: EditorCatalog): ValidationContext => ({
  decisionKeys: new Set(catalog.decisions.map((d) => d.key)),
  processKeys: new Set(catalog.processes.map((p) => p.key)),
  connectorNames: new Set(catalog.connectors.map((c) => c.name)),
  agentTopics: new Set(catalog.agents.map((a) => a.topic)),
  formKeys: new Set(catalog.forms.map((f) => f.key))
});

/** Connectors and agents from the engine, models from the registry; falls back to what ships with the UI */
async function loadCatalog(): Promise<EditorCatalog> {
  const [connectors, agents, models] = await Promise.all([
    listConnectors().catch(() => []),
    listAgents().catch(() => []),
    listModels().catch(() => [])
  ]);
  const merge = (local: { key: string; name: string }[], type: 'DMN' | 'BPMN') => {
    const byKey = new Map(local.map((m) => [m.key, m]));
    models.filter((m) => m.type === type).forEach((m) => byKey.set(m.key, { key: m.key, name: m.name }));
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  return { ...LOCAL_CATALOG, connectors, agents, decisions: merge(LOCAL_CATALOG.decisions, 'DMN'), processes: merge(LOCAL_CATALOG.processes, 'BPMN') };
}

export function ProcessEditor({ onOpenDecision }: ProcessEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const [modeler, setModeler] = useState<BpmnModeler | null>(null);
  const [model, setModel] = useState<ProcessModel>(ALL_PROCESSES[0]);
  const [catalog, setCatalog] = useState<EditorCatalog>(LOCAL_CATALOG);
  const [problems, setProblems] = useState<Problem[] | null>(null);

  useEffect(() => {
    const instance = new BpmnModeler({
      container: container.current!,
      // Teaches bpmn-js the flowable: attributes so they survive editing
      moddleExtensions: { flowable: flowableModdle },
      additionalModules: [platformPaletteModule]
    });
    installBadges(instance);
    setModeler(instance);
    return () => instance.destroy();
  }, []);

  useEffect(() => {
    loadCatalog().then(setCatalog);
  }, []);

  useEffect(() => {
    if (!modeler) return;
    let cancelled = false;
    setProblems(null);
    // Reopen what was last deployed, or the use case's starting file
    latestSource('BPMN', model.key)
      .catch(() => null)
      .then((xml) => (cancelled ? null : modeler.importXML(xml ?? model.xml)))
      .then((result) => {
        if (result) service<Canvas>(modeler, 'canvas').zoom('fit-viewport');
      });
    return () => {
      cancelled = true;
    };
  }, [modeler, model]);

  const validate = useMemo(
    () => () => (modeler ? validateDefinitions(modeler.getDefinitions(), contextFrom(catalog)) : []),
    [modeler, catalog]
  );

  // Problems update shortly after every change, so analysts see them while they work
  useEffect(() => {
    if (!modeler) return;
    const eventBus = service<EventBus>(modeler, 'eventBus');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setProblems(validate()), 400);
    };
    eventBus.on('commandStack.changed', schedule);
    eventBus.on('import.done', schedule);
    return () => {
      clearTimeout(timer);
      eventBus.off('commandStack.changed', schedule);
      eventBus.off('import.done', schedule);
    };
  }, [modeler, validate]);

  const focus = (problem: Problem) => {
    if (!modeler) return;
    const element = service<ElementRegistry>(modeler, 'elementRegistry').get(problem.elementId);
    if (!element) return;
    service<Selection>(modeler, 'selection').select(element);
    service<Canvas>(modeler, 'canvas').scrollToElement(element, 80);
  };

  const deploy = async () => {
    const found = validate();
    setProblems(found);
    const errors = found.filter((p) => p.level === 'error');
    if (errors.length) {
      throw new Error(`${errors.length} problem${errors.length > 1 ? 's' : ''} must be fixed before deploying; see the list under the diagram.`);
    }
    const { xml } = await modeler!.saveXML({ format: true });
    const deployed = await deployProcess(model.fileName, xml!);
    return `Deployed version ${deployed.version}. Running cases finish on their old version; new ones use this.`;
  };

  const errors = problems?.filter((p) => p.level === 'error').length ?? 0;
  const warnings = problems?.filter((p) => p.level === 'warning').length ?? 0;

  return (
    <EditorFrame
      title={model.name}
      hint={model.hint + ' Click any step to see and change what it does.'}
      onDeploy={deploy}
      actions={
        <>
          <ModelPicker label="Process" models={ALL_PROCESSES} value={model} onChange={setModel} />
          <Button variant="outlined" onClick={() => setProblems(validate())}>
            Check
          </Button>
        </>
      }
      footer={
        problems && (
          <Paper variant="outlined" sx={{ p: 1.5, maxHeight: 160, overflow: 'auto' }} data-testid="problems">
            {problems.length === 0 ? (
              <Typography variant="body2" color="success.main">
                No problems found. Ready to deploy.
              </Typography>
            ) : (
              <Stack spacing={0.5}>
                <Typography variant="subtitle2">
                  {errors} to fix{warnings ? `, ${warnings} to consider` : ''}
                </Typography>
                {problems.map((p, i) => (
                  <Stack key={`${p.elementId}-${i}`} direction="row" spacing={1} sx={{ alignItems: 'center', cursor: 'pointer' }} onClick={() => focus(p)}>
                    <Chip size="small" color={p.level === 'error' ? 'error' : 'warning'} label={p.level === 'error' ? 'fix' : 'consider'} />
                    <Typography variant="body2">{p.message}</Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        )
      }
    >
      <Box sx={{ display: 'flex', height: '100%' }}>
        <Box ref={container} sx={{ flex: 1, minWidth: 0 }} />
        <PropertiesPanel modeler={modeler} catalog={catalog} onOpenDecision={onOpenDecision} />
      </Box>
    </EditorFrame>
  );
}
