import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Chip, ListItemText, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import './editor.css';
import flowableModdle from './flowable-moddle.json';
import { EditorFrame, type Notice } from './EditorFrame';
import { ModelPicker } from './ModelPicker';
import { useCan } from '../project/ProjectContext';
import { isStarter, bundledOr, demoOnly, starterProcess } from '../project/bundled';
import { NewModelDialog } from './NewModelDialog';
import { ALL_DECISIONS, ALL_FORMS, ALL_PROCESSES } from '../usecases/catalog';
import { ALL_GROUPS } from '../personas';
import { loadForms } from '../forms/formsStore';
import { PropertiesPanel, type EditorCatalog } from './properties/PropertiesPanel';
import { platformPaletteModule } from './palette/platformPalette';
import { installBadges } from './badges';
import { catalogForXml, useObserved } from '../forms/variables/useVariableCatalog';
import type { ProcessCatalog } from '../forms/variables/variableCatalog';
import { ProcessDataPanel } from './ProcessDataPanel';
import { validateDefinitions, type Problem, type ValidationContext } from './validate';
import { service, type Canvas, type ElementRegistry, type EventBus, type Selection } from './services';
import { keepIfSame, mergeModels, sortModels, statusLabel, type EditorModel } from './editorModels';
import { downloadText, inspectModel, processTemplate, type ProcessTemplate } from './templates';
import { client } from '../client';
import { loadDirectory } from '../directory';

interface ProcessEditorProps {
  /** Called when the analyst asks to open a rules table from a rules task */
  onOpenDecision?: (key: string) => void;
  /** Called when the analyst asks to open the form of a task or start event */
  onOpenForm?: (key: string) => void;
  /** Process to open first (for example from the Models page) */
  initialKey?: string;
  /** Called whenever another model is shown, so the page URL can follow */
  onModelChange?: (key: string) => void;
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

/** Connectors and agents from the engine, deployed models and published forms from the registry; falls back to what ships with the UI */
async function loadCatalog(): Promise<EditorCatalog> {
  const [connectors, agents, models, forms, directory] = await Promise.all([
    client.connectors.catalog().catch(() => []),
    client.connectors.agents().catch(() => []),
    client.models.list().catch(() => []),
    loadForms(true),
    loadDirectory()
  ]);
  // Most recently deployed first, so what is being worked on is at the top of the lists
  const deployedAt = new Map<string, number>();
  models.filter((m) => m.status !== 'DRAFT').forEach((m) => deployedAt.set(`${m.type}/${m.key}`, Math.max(deployedAt.get(`${m.type}/${m.key}`) ?? 0, Date.parse(m.createdAt) || 0)));
  const recentFirst = <T extends { key: string }>(items: T[], type: string, label: (i: T) => string) =>
    [...items].sort((a, b) => (deployedAt.get(`${type}/${b.key}`) ?? 0) - (deployedAt.get(`${type}/${a.key}`) ?? 0) || label(a).localeCompare(label(b)));
  const merge = (local: { key: string; name: string }[], type: 'DMN' | 'BPMN') => {
    const byKey = new Map(local.map((m) => [m.key, m]));
    models.filter((m) => m.type === type && m.status !== 'DRAFT').forEach((m) => byKey.set(m.key, { key: m.key, name: m.name }));
    return recentFirst([...byKey.values()], type, (m) => m.name);
  };
  return {
    ...LOCAL_CATALOG,
    connectors,
    agents,
    decisions: merge(demoOnly(LOCAL_CATALOG.decisions), 'DMN'),
    processes: merge(demoOnly(LOCAL_CATALOG.processes), 'BPMN'),
    forms: recentFirst(forms.map((f) => ({ key: f.key, title: f.title })), 'FORM', (f) => f.title),
    groups: directory.groups.length ? directory.groups.map((g) => g.id) : LOCAL_CATALOG.groups,
    // forms come from the registry (and the bundled demo forms in the demo project, through loadForms)
    groupInfo: directory.groups,
    people: directory.users
  };
}

const NEW_HINT = 'Configure each step from the panel, save a draft as you go, and deploy when the check passes.';

export function ProcessEditor({ onOpenDecision, onOpenForm, initialKey, onModelChange }: ProcessEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importing = useRef(false);
  const pendingXml = useRef<string | null>(null);
  const [modeler, setModeler] = useState<BpmnModeler | null>(null);
  const [models, setModels] = useState<EditorModel[]>(() => mergeModels('BPMN', bundledOr(ALL_PROCESSES, starterProcess), []));
  const [model, setModel] = useState<EditorModel>(
    () => models.find((m) => m.key === initialKey) ?? models.find((m) => m.key === ALL_PROCESSES[0].key) ?? models[0]
  );
  const can = useCan();
  const editable = can('EDIT_PROCESSES');
  // The route follows the model shown, but only once the registry has answered: before that the model is a
  // bundled fallback and reporting it would overwrite the key the URL asked for
  const [registryLoaded, setRegistryLoaded] = useState(false);
  useEffect(() => {
    if (registryLoaded) onModelChange?.(model.key);
  }, [registryLoaded, model.key, onModelChange]);
  const [reloadToken, setReloadToken] = useState(0);
  const [catalog, setCatalog] = useState<EditorCatalog>(LOCAL_CATALOG);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [dataCatalog, setDataCatalog] = useState<ProcessCatalog | null>(null);
  const [dataOpen, setDataOpen] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name?: string } | null>(null);
  const observed = useObserved(model.status === 'new' ? null : model.key);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const instance = new BpmnModeler({
      container: container.current!,
      // Teaches bpmn-js the flowable: attributes so they survive editing
      moddleExtensions: { flowable: flowableModdle },
      additionalModules: [platformPaletteModule]
    });
    installBadges(instance);
    // The check scripts and tutorials drive the diagram through this handle (dev server only)
    if (import.meta.env.DEV) (window as unknown as { __bpmnModeler?: BpmnModeler }).__bpmnModeler = instance;
    const eventBus = service<EventBus>(instance, 'eventBus');
    eventBus.on('commandStack.changed', () => {
      if (!importing.current) setDirty(true);
    });
    setModeler(instance);
    return () => instance.destroy();
  }, []);

  /** Re-reads the registry and keeps the current selection (or selects a key) without reloading the diagram */
  const refreshModels = useCallback(async (selectKey?: string) => {
    const registry = await client.models.list().catch(() => []);
    const merged = mergeModels('BPMN', bundledOr(ALL_PROCESSES, starterProcess), registry);
    // Models that exist only in this editor (new, or whose draft was just discarded) stay listed as unsaved
    const unsaved = (prev: EditorModel[]) =>
      prev.filter((m) => !merged.some((r) => r.key === m.key)).map((m) => ({ ...m, status: 'new' as const, draftId: undefined }));
    setModels((prev) => sortModels([...merged, ...unsaved(prev)]));
    // Without a key to select, a starting point gives way to the newest real model of the project
    // The same object when nothing about the model changed: the picker resets what is being typed in it whenever its value changes
    setModel((prev) => keepIfSame(prev, !selectKey && isStarter(prev) ? (merged.find((m) => !isStarter(m)) ?? prev) : (merged.find((m) => m.key === (selectKey ?? prev.key)) ?? unsaved([prev])[0])));
    setRegistryLoaded(true);
    setCatalog(await loadCatalog());
  }, []);

  // A new key in the URL opens that model; the URL catching up with the model already shown changes nothing
  const shownKey = useRef<string | null>(null);
  shownKey.current = registryLoaded ? model.key : null;
  useEffect(() => {
    if (initialKey && initialKey === shownKey.current) return;
    refreshModels(initialKey);
  }, [refreshModels, initialKey]);

  const importXml = useCallback(
    async (xml: string) => {
      if (!modeler) return;
      importing.current = true;
      try {
        await modeler.importXML(xml);
        const canvas = service<Canvas>(modeler, 'canvas');
        canvas.zoom('fit-viewport');
        // Leave room for the palette on the left, so the start event is not hidden behind it
        const view = canvas.viewbox();
        const room = 130 / view.scale;
        canvas.viewbox({ x: view.x - room, y: view.y, width: view.width + room, height: view.height });
      } finally {
        setTimeout(() => {
          importing.current = false;
        }, 50);
      }
      setDirty(false);
    },
    [modeler]
  );

  // Opens the model's working copy (draft, else last deployed, else the bundled file) whenever the key changes
  useEffect(() => {
    if (!modeler) return;
    let cancelled = false;
    setProblems(null);
    (async () => {
      let xml = pendingXml.current;
      pendingXml.current = null;
      if (!xml) {
        const copy = await client.models.workingCopy('BPMN', model.key).catch(() => null);
        xml = copy?.xml ?? model.xml ?? null;
      }
      if (!cancelled && xml) await importXml(xml);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeler, model.key, reloadToken, importXml]);

  const validate = useMemo(
    () => () => (modeler ? validateDefinitions(modeler.getDefinitions(), contextFrom(catalog)) : []),
    [modeler, catalog]
  );

  // The structural problems plus the data ones (a rules task whose table reads data nothing earlier provides);
  // the data catalogue of the diagram as edited is refreshed at the same time, for the panel and the pickers
  const validateAll = useCallback(async (): Promise<Problem[]> => {
    const found = validate();
    if (!modeler) return found;
    try {
      const { xml } = await modeler.saveXML({ format: false });
      const data = await catalogForXml(xml ?? '');
      setDataCatalog(data);
      return [...found, ...(data?.problems ?? []).map((p): Problem => ({ level: 'warning', elementId: p.elementId, element: `"${p.step}"`, message: p.message }))];
    } catch {
      return found;
    }
  }, [modeler, validate]);

  // Which element is selected, for the Data panel
  useEffect(() => {
    if (!modeler) return;
    const eventBus = service<EventBus>(modeler, 'eventBus');
    const onSelect = (e: { newSelection?: { id: string; businessObject?: { name?: string }; labelTarget?: unknown }[] }) => {
      const first = e.newSelection?.[0];
      setSelected(first && !first.labelTarget ? { id: first.id, name: first.businessObject?.name } : null);
    };
    eventBus.on('selection.changed', onSelect);
    return () => eventBus.off('selection.changed', onSelect);
  }, [modeler]);

  // Problems update shortly after every change, so analysts see them while they work. The listeners are
  // registered once per modeler and call the latest validateAll through a ref: re-registering on every
  // catalogue change used to cancel the validation scheduled by an import that had just finished.
  const validateRef = useRef(validateAll);
  validateRef.current = validateAll;
  useEffect(() => {
    if (!modeler) return;
    const eventBus = service<EventBus>(modeler, 'eventBus');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => setProblems(await validateRef.current()), 400);
    };
    eventBus.on('commandStack.changed', schedule);
    eventBus.on('import.done', schedule);
    return () => {
      clearTimeout(timer);
      eventBus.off('commandStack.changed', schedule);
      eventBus.off('import.done', schedule);
    };
  }, [modeler]);
  // A catalogue that arrives after the diagram re-checks it (a table deployed meanwhile, a connector added)
  useEffect(() => {
    if (!modeler || catalog === LOCAL_CATALOG) return;
    const timer = setTimeout(async () => setProblems(await validateRef.current()), 450);
    return () => clearTimeout(timer);
  }, [modeler, catalog]);

  const focus = (problem: Problem) => {
    if (!modeler) return;
    const element = service<ElementRegistry>(modeler, 'elementRegistry').get(problem.elementId);
    if (!element) return;
    service<Selection>(modeler, 'selection').select(element);
    service<Canvas>(modeler, 'canvas').scrollToElement(element, 80);
  };

  const currentXml = async () => (await modeler!.saveXML({ format: true })).xml!;

  const deploy = async () => {
    const found = await validateAll();
    setProblems(found);
    const errors = found.filter((p) => p.level === 'error');
    if (errors.length) {
      throw new Error(`${errors.length} problem${errors.length > 1 ? 's' : ''} must be fixed before deploying; see the list under the diagram.`);
    }
    const deployed = await client.models.deployProcess(model.fileName, await currentXml());
    setDirty(false);
    await refreshModels(deployed.key);
    return `Deployed version ${deployed.version}. Running cases finish on their old version; new ones use this.`;
  };

  const act = async (label: string, action: () => Promise<string | void>) => {
    try {
      const message = await action();
      setNotice({ ok: true, message: message ?? label });
    } catch (e) {
      setNotice({ ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  };

  const save = () =>
    act('Draft saved.', async () => {
      const saved = await client.models.saveDraft(await currentXml(), model.fileName);
      setDirty(false);
      await refreshModels(saved.key);
      return `Draft of "${saved.name || saved.key}" saved. It is not deployed; running cases are unaffected.`;
    });

  const removeModel = (m: EditorModel) =>
    act('Deleted.', async () => {
      await client.models.delete(m.type, m.key);
      setModels((prev) => prev.filter((x) => x.key !== m.key));
      await refreshModels(m.key === model.key ? models.find((x) => x.key !== m.key && x.status !== 'new')?.key : model.key);
      return `"${m.name}" deleted.`;
    });

  const create = (name: string, key: string, template: ProcessTemplate) => {
    setNewOpen(false);
    const created: EditorModel = { key, name, type: 'BPMN', fileName: `${key}.bpmn20.xml`, status: 'new', version: 0, xml: processTemplate(template, key, name), hint: NEW_HINT };
    pendingXml.current = created.xml!;
    setModels((prev) => sortModels([...prev, created]));
    setModel(created);
    setNotice({ ok: true, message: `"${name}" created. Configure its steps, then save a draft or deploy.` });
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    const info = inspectModel(text);
    if (!info || info.type !== 'BPMN') {
      setNotice({ ok: false, message: `${file.name} is not a BPMN file (a DMN table goes to the Rules tab).` });
      return;
    }
    const existing = models.find((m) => m.key === info.key);
    const opened: EditorModel = existing
      ? { ...existing, fileName: file.name }
      : { key: info.key, name: info.name || info.key, type: 'BPMN', fileName: file.name, status: 'new', version: 0, hint: NEW_HINT };
    if (existing && existing.key === model.key) {
      await importXml(text);
      setDirty(true);
    } else {
      pendingXml.current = text;
      setModels((prev) => (existing ? prev : sortModels([...prev, opened])));
      setModel(opened);
      setTimeout(() => setDirty(true), 200);
    }
    setNotice({
      ok: true,
      message: existing
        ? `${file.name} opened as a new version of "${existing.name}". Save a draft or deploy to keep it.`
        : `${file.name} opened as "${opened.name}". Save a draft or deploy to keep it.`
    });
  };

  const exportFile = () => act('Exported.', async () => {
    downloadText(model.fileName, await currentXml());
    return `${model.fileName} downloaded.`;
  });

  const removeDraft = () =>
    act('Draft deleted.', async () => {
      if (!model.draftId) return;
      await client.models.deleteDraft(model.draftId);
      await refreshModels(model.key);
      setReloadToken((t) => t + 1);
      return model.version ? `Draft discarded; showing deployed version ${model.version}.` : 'Draft discarded.';
    });

  const errors = problems?.filter((p) => p.level === 'error').length ?? 0;
  const warnings = problems?.filter((p) => p.level === 'warning').length ?? 0;

  return (
    <EditorFrame
      permission="EDIT_PROCESSES"
      title={model.name}
      hint={model.hint + ' Click any step to see and change what it does.'}
      status={
        <>
          <Chip size="small" label={statusLabel(model)} color={model.status === 'draft' ? 'warning' : model.status === 'deployed' ? 'success' : 'default'} variant="outlined" />
          {dirty && <Chip size="small" label="unsaved changes" color="warning" />}
        </>
      }
      onDeploy={deploy}
      notice={notice}
      actions={
        <>
          <ModelPicker label="Process" models={models} value={model} onChange={setModel} isDirty={() => dirty} deletable={(m) => can('DELETE_MODELS') && !m.xml && m.status !== 'new'} onDelete={removeModel} caption={statusLabel} />
          <Button variant="outlined" onClick={() => setNewOpen(true)} disabled={!editable}>
            New
          </Button>
          <Button variant="outlined" endIcon={<ArrowDropDownIcon />} onClick={(e) => setMenuAnchor(e.currentTarget)}>
            File
          </Button>
          <Menu open={menuAnchor !== null} anchorEl={menuAnchor} onClose={() => setMenuAnchor(null)}>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                fileInput.current?.click();
              }}
            >
              <ListItemText primary="Import a BPMN file…" secondary="Made here or in another tool" />
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                exportFile();
              }}
            >
              <ListItemText primary="Export as file" secondary={model.fileName} />
            </MenuItem>
            <MenuItem
              disabled={model.status !== 'draft'}
              onClick={() => {
                setMenuAnchor(null);
                removeDraft();
              }}
            >
              <ListItemText primary="Discard draft" secondary="Back to the deployed version" />
            </MenuItem>
          </Menu>
          <input
            ref={fileInput}
            type="file"
            accept=".bpmn,.xml,.bpmn20.xml"
            hidden
            data-testid="import-bpmn"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) importFile(file);
            }}
          />
          <Button variant="outlined" onClick={save} disabled={!editable} sx={{ whiteSpace: 'nowrap' }}>
            Save draft
          </Button>
          <Button variant="outlined" onClick={async () => setProblems(await validateAll())}>
            Check
          </Button>
          <Button variant={dataOpen ? 'contained' : 'outlined'} color="inherit" onClick={() => setDataOpen((o) => !o)} data-testid="toggle-data-panel" sx={{ whiteSpace: 'nowrap' }}>
            Data{dataCatalog ? ` (${dataCatalog.variables.length})` : ''}
          </Button>
        </>
      }
      footer={
        <>
          {dataOpen && (
            <Paper variant="outlined" sx={{ p: 1.5, maxHeight: 280, overflow: 'auto', mb: problems ? 1 : 0 }}>
              <ProcessDataPanel
                catalog={dataCatalog}
                selectedId={selected?.id ?? null}
                selectedName={selected?.name}
                observed={observed}
                onSelectStep={(id) => {
                  if (!modeler) return;
                  const element = service<ElementRegistry>(modeler, 'elementRegistry').get(id);
                  if (!element) return;
                  service<Selection>(modeler, 'selection').select(element);
                  service<Canvas>(modeler, 'canvas').scrollToElement(element, 80);
                }}
              />
            </Paper>
          )}
          {problems && (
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
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', height: '100%' }}>
        <Box ref={container} sx={{ flex: 1, minWidth: 0 }} />
        <PropertiesPanel modeler={modeler} catalog={catalog} dataCatalog={dataCatalog} refreshCatalog={() => void loadCatalog().then(setCatalog)} onOpenDecision={onOpenDecision} onOpenForm={onOpenForm} />
      </Box>
      <NewModelDialog open={newOpen} kind="process" existingKeys={models.map((m) => m.key)} onClose={() => setNewOpen(false)} onCreate={create} />
    </EditorFrame>
  );
}
