// The settings panel next to the diagram: shows what the selected element does, in business
// language, and writes changes back through bpmn-js so undo/redo and the XML stay consistent.
import { useEffect, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type BpmnModeler from 'bpmn-js/lib/Modeler';
import { is } from 'bpmn-js/lib/util/ModelUtil';
import { service, writer, type Canvas, type DiagramElement, type EventBus } from '../services';
import { bo, documentation, elementLabel, SERVICE_KINDS, serviceKind, setDocumentation, setProps } from './elementModel';
import { TextProp } from './fields';
import { AdvancedSection, ElementSections } from './sections';
import { NO_VARIABLES, type VariableContext } from './VariablePicker';
import type { ProcessCatalog } from '../../forms/variables/variableCatalog';
import { type AgentInfo, type ConnectorInfo } from '@orchestration/client';

export interface EditorCatalog {
  connectors: ConnectorInfo[];
  agents: AgentInfo[];
  decisions: { key: string; name: string }[];
  processes: { key: string; name: string }[];
  forms: { key: string; title: string }[];
  groups: string[];
  /** From the directory: what each group is, and who belongs to it */
  groupInfo?: { id: string; label: string; description?: string }[];
  people?: { id: string; name: string; title?: string; groups: string[] }[];
}

interface PropertiesPanelProps {
  modeler: BpmnModeler | null;
  catalog: EditorCatalog;
  /** The data catalogue of the process as edited (what each step writes and reads) */
  dataCatalog?: ProcessCatalog | null;
  refreshCatalog?: () => void;
  onOpenDecision?: (key: string) => void;
  onOpenForm?: (key: string) => void;
}

const panelSx = {
  width: 360,
  flexShrink: 0,
  borderLeft: 1,
  borderColor: 'divider',
  overflow: 'auto',
  p: 2,
  bgcolor: 'background.paper'
} as const;

function hintFor(element: DiagramElement): string {
  const b = bo(element);
  if (is(b, 'bpmn:Process')) return 'Settings for the whole process.';
  if (is(b, 'bpmn:UserTask')) return 'A person completes this step through a form.';
  if (is(b, 'bpmn:ServiceTask')) return SERVICE_KINDS.find((k) => k.value === serviceKind(b))!.description;
  if (is(b, 'bpmn:CallActivity')) return 'Runs another process as a sub-case and waits for it.';
  if (is(b, 'bpmn:SequenceFlow')) return 'A path from one element to the next.';
  if (is(b, 'bpmn:StartEvent')) return 'Where a case begins.';
  if (is(b, 'bpmn:EndEvent')) return 'Where a case (or a branch of it) ends.';
  return '';
}

export function PropertiesPanel({ modeler, catalog, dataCatalog, refreshCatalog, onOpenDecision, onOpenForm }: PropertiesPanelProps) {
  const [element, setElement] = useState<DiagramElement | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!modeler) return;
    const eventBus = service<EventBus>(modeler, 'eventBus');
    const canvas = service<Canvas>(modeler, 'canvas');
    const root = () => {
      try {
        return canvas.getRootElement();
      } catch {
        return null;
      }
    };
    const onSelect = (e: { newSelection?: DiagramElement[] }) => {
      const first = e.newSelection?.[0];
      setElement(first ? (first.labelTarget ?? first) : root());
    };
    const onChange = () => setTick((t) => t + 1);
    const onImport = () => setElement(root());
    eventBus.on('selection.changed', onSelect);
    eventBus.on('elements.changed', onChange);
    eventBus.on('import.done', onImport);
    setElement(root());
    return () => {
      eventBus.off('selection.changed', onSelect);
      eventBus.off('elements.changed', onChange);
      eventBus.off('import.done', onImport);
    };
  }, [modeler]);

  if (!modeler || !element || !element.businessObject) {
    return (
      <Box sx={panelSx} data-testid="properties-panel">
        <Typography variant="body2" color="text.secondary">
          Select a step to see its settings.
        </Typography>
      </Box>
    );
  }

  const w = writer(modeler);
  const b = bo(element);
  const isProcess = is(b, 'bpmn:Process');
  const definitions = modeler.getDefinitions();
  // A path reads what its source step had; a boundary event what the step it sits on had
  const scopeId = is(b, 'bpmn:SequenceFlow') ? b.sourceRef?.id : is(b, 'bpmn:BoundaryEvent') ? b.attachedToRef?.id : element.id;
  const variables: VariableContext = dataCatalog
    ? { catalog: dataCatalog, availableHere: scopeId && dataCatalog.availableAt[scopeId] ? new Set(dataCatalog.availableAt[scopeId]) : null }
    : NO_VARIABLES;

  return (
    <Box sx={panelSx} data-testid="properties-panel">
      <Stack spacing={2} key={element.id}>
        <Box>
          <Typography variant="overline" color="primary" sx={{ lineHeight: 1.4 }}>
            {elementLabel(b)}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {hintFor(element)}
          </Typography>
        </Box>
        {!isProcess && <TextProp label="Name" value={b.name} onCommit={(v) => setProps(w, element, { name: v || undefined })} />}
        <ElementSections element={element} w={w} catalog={catalog} definitions={definitions} variables={variables} refreshCatalog={refreshCatalog} onOpenDecision={onOpenDecision} onOpenForm={onOpenForm} />
        <TextProp label="Notes for the team" value={documentation(b)} multiline onCommit={(v) => setDocumentation(w, element, v)} />
        <AdvancedSection element={element} w={w} catalog={catalog} definitions={definitions} variables={variables} />
      </Stack>
    </Box>
  );
}
