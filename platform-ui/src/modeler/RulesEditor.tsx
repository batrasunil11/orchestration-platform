import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, ListItemText, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material';
import { DmnDecisionTree } from '@orchestration/dmn-tree';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import DmnModeler from 'dmn-js/lib/Modeler';
import 'dmn-js/dist/assets/diagram-js.css';
import 'dmn-js/dist/assets/dmn-js-shared.css';
import 'dmn-js/dist/assets/dmn-js-drd.css';
import 'dmn-js/dist/assets/dmn-js-decision-table.css';
import 'dmn-js/dist/assets/dmn-js-decision-table-controls.css';
import 'dmn-js/dist/assets/dmn-js-literal-expression.css';
import 'dmn-js/dist/assets/dmn-font/css/dmn-embedded.css';
import { EditorFrame, type Notice } from './EditorFrame';
import { ModelPicker } from './ModelPicker';
import { useCan } from '../project/ProjectContext';
import { isStarter, bundledOr, starterDecision } from '../project/bundled';
import { NewModelDialog } from './NewModelDialog';
import { ALL_DECISIONS } from '../usecases/catalog';
import { keepIfSame, mergeModels, sortModels, statusLabel, type EditorModel } from './editorModels';
import { decisionTemplate, downloadText, inspectModel } from './templates';
import { type DecisionTestResult } from '@orchestration/client';
import { client } from '../client';

interface RulesEditorProps {
  /** Rules table to open first (for example when coming from a rules task in the process editor) */
  initialKey?: string;
  /** Called whenever another model is shown, so the page URL can follow */
  onModelChange?: (key: string) => void;
}

const NEW_HINT = 'Rename the input and output, add rows, then save a draft or deploy.';

export function RulesEditor({ initialKey, onModelChange }: RulesEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const modeler = useRef<DmnModeler | null>(null);
  const pendingXml = useRef<string | null>(null);
  /** The table as last loaded or saved, to tell whether the person changed it since */
  const baseline = useRef('');
  const [models, setModels] = useState<EditorModel[]>(() => mergeModels('DMN', bundledOr(ALL_DECISIONS, starterDecision), []));
  const [model, setModel] = useState<EditorModel>(
    () => models.find((d) => d.key === initialKey) ?? models.find((d) => d.key === ALL_DECISIONS[0].key) ?? models[0]
  );
  const can = useCan();
  const editable = can('EDIT_RULES');
  // The route follows the model shown, but only once the registry has answered: before that the model is a
  // bundled fallback and reporting it would overwrite the key the URL asked for
  const [registryLoaded, setRegistryLoaded] = useState(false);
  useEffect(() => {
    if (registryLoaded) onModelChange?.(model.key);
  }, [registryLoaded, model.key, onModelChange]);
  const [reloadToken, setReloadToken] = useState(0);
  const [results, setResults] = useState<DecisionTestResult[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  // the table as it stands in the editor, shown as a decision tree
  const [treeXml, setTreeXml] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const instance = new DmnModeler({ container: container.current! });
    modeler.current = instance;
    return () => instance.destroy();
  }, []);

  const refreshModels = useCallback(async (selectKey?: string) => {
    const registry = await client.models.list().catch(() => []);
    const merged = mergeModels('DMN', bundledOr(ALL_DECISIONS, starterDecision), registry);
    const unsaved = (prev: EditorModel[]) =>
      prev.filter((m) => !merged.some((r) => r.key === m.key)).map((m) => ({ ...m, status: 'new' as const, draftId: undefined }));
    setModels((prev) => sortModels([...merged, ...unsaved(prev)]));
    // Without a key to select, a starting point gives way to the newest real model of the project
    // The same object when nothing about the model changed: the picker resets what is being typed in it whenever its value changes
    setModel((prev) => keepIfSame(prev, !selectKey && isStarter(prev) ? (merged.find((m) => !isStarter(m)) ?? prev) : (merged.find((m) => m.key === (selectKey ?? prev.key)) ?? unsaved([prev])[0])));
    setRegistryLoaded(true);
  }, []);

  // A new key in the URL opens that model; the URL catching up with the model already shown changes nothing
  const shownKey = useRef<string | null>(null);
  shownKey.current = registryLoaded ? model.key : null;
  useEffect(() => {
    if (initialKey && initialKey === shownKey.current) return;
    refreshModels(initialKey);
  }, [refreshModels, initialKey]);

  const importXml = useCallback(async (xml: string) => {
    const instance = modeler.current!;
    await instance.importXML(xml);
    // Open the table itself rather than the (empty) requirements diagram
    const table = instance.getViews().find((view) => view.type === 'decisionTable');
    if (table) await instance.open(table);
    baseline.current = (await instance.saveXML({ format: true })).xml;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setResults(null);
    setTestError(null);
    (async () => {
      let xml = pendingXml.current;
      pendingXml.current = null;
      if (!xml) {
        const copy = await client.models.workingCopy('DMN', model.key).catch(() => null);
        xml = copy?.xml ?? model.xml ?? null;
      }
      if (!cancelled && xml) await importXml(xml);
    })();
    return () => {
      cancelled = true;
    };
  }, [model.key, reloadToken, importXml]);

  const currentXml = async () => (await modeler.current!.saveXML({ format: true })).xml;
  const isDirty = async () => baseline.current !== '' && (await currentXml()) !== baseline.current;

  const runTests = async () => {
    if (!model.tests?.length) return;
    setTesting(true);
    setTestError(null);
    try {
      setResults(await client.models.testDecision(await currentXml(), model.tests));
    } catch (e) {
      setResults(null);
      setTestError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const deploy = async () => {
    const xml = await currentXml();
    const { model: deployed, changes } = await client.models.deployDecision(model.fileName, xml);
    baseline.current = xml;
    await refreshModels(deployed.key);
    return `Deployed version ${deployed.version}. New cases use it immediately; ${changes.length} cell(s) were translated for the engine.`;
  };

  const act = async (action: () => Promise<string | void>) => {
    try {
      const message = await action();
      if (message) setNotice({ ok: true, message });
    } catch (e) {
      setNotice({ ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  };

  const save = () =>
    act(async () => {
      const xml = await currentXml();
      const saved = await client.models.saveDraft(xml, model.fileName);
      baseline.current = xml;
      await refreshModels(saved.key);
      return `Draft of "${saved.name || saved.key}" saved. Processes keep using the deployed version until you deploy.`;
    });

  const removeModel = (m: EditorModel) =>
    act(async () => {
      await client.models.delete(m.type, m.key);
      setModels((prev) => prev.filter((x) => x.key !== m.key));
      await refreshModels(m.key === model.key ? models.find((x) => x.key !== m.key && x.status !== 'new')?.key : model.key);
      return `"${m.name}" deleted.`;
    });

  const create = (name: string, key: string) => {
    setNewOpen(false);
    const created: EditorModel = { key, name, type: 'DMN', fileName: `${key}.dmn`, status: 'new', version: 0, xml: decisionTemplate(key, name), hint: NEW_HINT };
    pendingXml.current = created.xml!;
    setModels((prev) => sortModels([...prev, created]));
    setModel(created);
    setNotice({ ok: true, message: `"${name}" created. Edit the table, then save a draft or deploy.` });
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    const info = inspectModel(text);
    if (!info || info.type !== 'DMN') {
      setNotice({ ok: false, message: `${file.name} is not a DMN file (a process goes to the Process tab).` });
      return;
    }
    const existing = models.find((m) => m.key === info.key);
    const opened: EditorModel = existing
      ? { ...existing, fileName: file.name }
      : { key: info.key, name: info.name || info.key, type: 'DMN', fileName: file.name, status: 'new', version: 0, hint: NEW_HINT };
    if (existing && existing.key === model.key) {
      await importXml(text);
    } else {
      pendingXml.current = text;
      setModels((prev) => (existing ? prev : sortModels([...prev, opened])));
      setModel(opened);
    }
    setNotice({ ok: true, message: `${file.name} opened as "${opened.name}". Save a draft or deploy to keep it.` });
  };

  const exportFile = () =>
    act(async () => {
      downloadText(model.fileName, await currentXml());
      return `${model.fileName} downloaded.`;
    });

  const removeDraft = () =>
    act(async () => {
      if (!model.draftId) return;
      await client.models.deleteDraft(model.draftId);
      await refreshModels(model.key);
      setReloadToken((t) => t + 1);
      return model.version ? `Draft discarded; showing deployed version ${model.version}.` : 'Draft discarded.';
    });

  const passed = results?.filter((r) => r.passed).length ?? 0;
  const testCount = model.tests?.length ?? 0;

  return (
    <EditorFrame
      permission="EDIT_RULES"
      title={model.name}
      hint={model.hint + ' Lists like "BB","B" and ranges like [1..5] are fine.' + (testCount ? ' Run the tests, then deploy.' : '')}
      status={<Chip size="small" label={statusLabel(model)} color={model.status === 'draft' ? 'warning' : model.status === 'deployed' ? 'success' : 'default'} variant="outlined" />}
      onDeploy={deploy}
      notice={notice}
      actions={
        <>
          <ModelPicker label="Rules table" models={models} value={model} onChange={setModel} isDirty={isDirty} deletable={(m) => can('DELETE_MODELS') && !m.xml && m.status !== 'new'} onDelete={removeModel} caption={statusLabel} />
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
              <ListItemText primary="Import a DMN file…" secondary="Made here or in another tool" />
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
            accept=".dmn,.xml"
            hidden
            data-testid="import-dmn"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) importFile(file);
            }}
          />
          <Button variant="outlined" onClick={async () => setTreeXml(await currentXml())} sx={{ whiteSpace: 'nowrap' }} data-testid="rules-tree">
            Decision tree
          </Button>
          <Button variant="outlined" onClick={save} disabled={!editable} sx={{ whiteSpace: 'nowrap' }}>
            Save draft
          </Button>
          {testCount > 0 && (
            <Button variant="outlined" onClick={runTests} disabled={testing}>
              {testing ? 'Running…' : `Run tests (${testCount})`}
            </Button>
          )}
        </>
      }
      footer={
        (results || testError) && (
          <Paper variant="outlined" sx={{ p: 1.5, maxHeight: 220, overflow: 'auto' }}>
            {testError && (
              <Typography color="error" variant="body2">
                {testError}
              </Typography>
            )}
            {results && (
              <Stack spacing={0.75}>
                <Typography variant="subtitle2">
                  {passed} of {results.length} test cases pass
                </Typography>
                {results.map((r) => (
                  <Stack key={r.name} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Chip size="small" color={r.passed ? 'success' : 'error'} label={r.passed ? 'pass' : 'fail'} />
                    <Typography variant="body2" sx={{ flexGrow: 1 }}>
                      {r.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                      {r.error ?? JSON.stringify(r.actual)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        )
      }
    >
      <Box ref={container} sx={{ height: '100%', overflow: 'auto' }} />
      <NewModelDialog open={newOpen} kind="rules" existingKeys={models.map((m) => m.key)} onClose={() => setNewOpen(false)} onCreate={create} />
      <Dialog open={treeXml !== null} onClose={() => setTreeXml(null)} fullWidth maxWidth="xl">
        <DialogTitle>{model.name} as a decision tree</DialogTitle>
        <DialogContent dividers sx={{ p: 0, height: '75vh' }}>
          {treeXml && <DmnDecisionTree xml={treeXml} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTreeXml(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </EditorFrame>
  );
}
