// The form builder page: the designer (palette, canvas, properties) with drafts and publishing
// through the registry like every other model. Definitions the designer cannot represent are edited
// as JSON.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, Box, Button, Chip, ListItemText, Menu, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import { EditorFrame, type Notice } from '../modeler/EditorFrame';
import { ModelPicker } from '../modeler/ModelPicker';
import { useCan } from '../project/ProjectContext';
import { isStarter, bundledOr, demoOnly, starterFormDefinition } from '../project/bundled';
import { NewModelDialog } from '../modeler/NewModelDialog';
import { keepIfSame, mergeModels, sortModels, statusLabel, type EditorModel } from '../modeler/editorModels';
import { downloadText } from '../modeler/templates';
import { SelectProp, TextProp } from '../modeler/properties/fields';
import { fromEntry } from '@orchestration/forms';
import { ALL_FORMS, ALL_PROCESSES, type FormDefinition } from '../usecases/catalog';
import { loadForms } from './formsStore';
import { allCells, allFields, defaultSpan, fromDefinition, isDataField, nextId, sampleContext, toDefinition, type FieldSpec, type FormSpec } from './fieldModel';
import { insertCell } from './blocks';
import { applyCalculations, calculationsOf } from '@orchestration/forms';
import { GRID } from '@orchestration/forms';
import { referencedVariables } from '@orchestration/forms';
import { labelOf } from '@orchestration/forms';
import { Designer } from './designer/Designer';
import type { VariableOption } from './designer/RuleEditor';
import { useObserved, useVariableCatalog } from './variables/useVariableCatalog';
import { SOURCE_LABELS, usagesOf, type FormUsage } from './variables/variableCatalog';
import { fieldTypeFor, TYPE_LABELS, VariablesPanel } from './variables/VariablesPanel';
import { client } from '../client';

interface FormsPageProps {
  /** Form to open first (for example from the Models page) */
  initialKey?: string;
  /** Called whenever another model is shown, so the page URL can follow */
  onModelChange?: (key: string) => void;
}

const asLocal = (f: FormDefinition, hint: string) => ({ key: f.key, name: f.title, fileName: `${f.key}.form.json`, xml: JSON.stringify(f, null, 2), hint });
/** The demo forms in the demo project; a blank starting point elsewhere */
const local = () => bundledOr(ALL_FORMS.map((f) => asLocal(f, 'Demo form.')), () => asLocal(starterFormDefinition(), 'A starting point for this project: rename it with New, or pick a form once some are published.'));
const NEW_HINT = 'Drag controls onto the canvas, watch the form take shape, save a draft as you go, publish when it is ready.';

const emptyDefinition = (key: string, title: string): FormDefinition => ({ key, title, context: [], schema: { type: 'object', properties: {} }, uiSchema: {} });

/** Variables a form refers to anywhere: case details, display blocks, rules */
function referenced(spec: FormSpec): string[] {
  const names = new Set<string>(spec.context);
  const cells = allCells(spec.blocks);
  cells.forEach((c) => {
    c.variables?.forEach((v) => names.add(v));
    if (c.variable) names.add(c.variable);
    Object.values(c.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
    if (c.text) for (const m of c.text.matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)) names.add(m[1]);
    if (c.href) for (const m of c.href.matchAll(/\{\{\s*([A-Za-z_][\w]*)/g)) names.add(m[1]);
    Object.values(c.params ?? {}).forEach((v) => names.add(v.split('.')[0]));
    if (c.query) names.add(c.query.split('.')[0]);
  });
  const walk = (blocks: FormSpec['blocks']) =>
    blocks.forEach((b) => {
      if (b.kind === 'section') {
        Object.values(b.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
        walk(b.blocks);
      } else if (b.kind === 'tabs') {
        b.tabs.forEach((t) => {
          Object.values(t.rules ?? {}).forEach((r) => referencedVariables(r).forEach((v) => names.add(v)));
          walk(t.blocks);
        });
      }
    });
  walk(spec.blocks);
  return [...names];
}

export function FormsPage({ initialKey, onModelChange }: FormsPageProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingJson = useRef<string | null>(null);
  const [models, setModels] = useState<EditorModel[]>(() => mergeModels('FORM', local(), []));
  const [model, setModel] = useState<EditorModel>(() => models.find((m) => m.key === initialKey) ?? models.find((m) => m.key === ALL_FORMS[0].key) ?? models[0]);
  const can = useCan();
  const editable = can('EDIT_FORMS');
  // The route follows the model shown, but only once the registry has answered: before that the model is a
  // bundled fallback and reporting it would overwrite the key the URL asked for
  const [registryLoaded, setRegistryLoaded] = useState(false);
  useEffect(() => {
    if (registryLoaded) onModelChange?.(model.key);
  }, [registryLoaded, model.key, onModelChange]);
  const [reloadToken, setReloadToken] = useState(0);
  const [definition, setDefinition] = useState<FormDefinition>(() => emptyDefinition(model.key, model.name));
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [mode, setMode] = useState<'design' | 'json'>('design');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [designerKey, setDesignerKey] = useState(0);
  const [processes, setProcesses] = useState<{ key: string; name: string }[]>(demoOnly(ALL_PROCESSES).map((p) => ({ key: p.key, name: p.name })));
  // The variable catalogue: which process step shows this form, what exists there, sample values
  const [catalogToken, setCatalogToken] = useState(0);
  const { catalogs, forms: catalogForms, loading: catalogLoading } = useVariableCatalog(catalogToken);
  const [usage, setUsage] = useState<FormUsage | null>(null);
  const [sampleOverrides, setSampleOverrides] = useState<Record<string, unknown>>({});
  const [variablesOpen, setVariablesOpen] = useState(false);

  const refreshModels = useCallback(async (selectKey?: string) => {
    const registry = await client.models.list().catch(() => []);
    const merged = mergeModels('FORM', local(), registry);
    const unsaved = (prev: EditorModel[]) =>
      prev.filter((m) => !merged.some((r) => r.key === m.key)).map((m) => ({ ...m, status: 'new' as const, draftId: undefined }));
    setModels((prev) => sortModels([...merged, ...unsaved(prev)]));
    // Without a key to select, a starting point gives way to the newest real model of the project
    // The same object when nothing about the model changed: the picker resets what is being typed in it whenever its value changes
    setModel((prev) => keepIfSame(prev, !selectKey && isStarter(prev) ? (merged.find((m) => !isStarter(m)) ?? prev) : (merged.find((m) => m.key === (selectKey ?? prev.key)) ?? unsaved([prev])[0])));
    setRegistryLoaded(true);
    const byKey = new Map(demoOnly(ALL_PROCESSES).map((p) => [p.key, { key: p.key, name: p.name }]));
    registry.filter((m) => m.type === 'BPMN' && m.status !== 'DRAFT').forEach((m) => byKey.set(m.key, { key: m.key, name: m.name }));
    setProcesses([...byKey.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }, []);

  // A new key in the URL opens that model; the URL catching up with the model already shown changes nothing
  const shownKey = useRef<string | null>(null);
  shownKey.current = registryLoaded ? model.key : null;
  useEffect(() => {
    if (initialKey && initialKey === shownKey.current) return;
    refreshModels(initialKey);
  }, [refreshModels, initialKey]);

  /** Puts a definition in the editor: designer when it can be represented, JSON otherwise */
  const open = useCallback((def: FormDefinition) => {
    setDefinition(def);
    const s = fromDefinition(def);
    setSpec(s);
    setMode(s ? 'design' : 'json');
    setJsonText(JSON.stringify(def, null, 2));
    setJsonError(null);
    setDirty(false);
    setDesignerKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let json = pendingJson.current;
      pendingJson.current = null;
      if (!json) {
        const copy = await client.models.workingCopy('FORM', model.key).catch(() => null);
        json = copy?.xml ?? model.xml ?? null;
      }
      if (cancelled) return;
      try {
        open(json ? JSON.parse(json) : emptyDefinition(model.key, model.name));
      } catch (e) {
        setNotice({ ok: false, message: `Cannot read the form: ${e instanceof Error ? e.message : String(e)}` });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [model.key, model.xml, model.name, reloadToken, open]);

  const change = useCallback((next: FormSpec) => {
    setSpec(next);
    const def = toDefinition(next);
    setDefinition(def);
    setJsonText(JSON.stringify(def, null, 2));
    setDirty(true);
  }, []);

  const applyJson = () => {
    try {
      const def = JSON.parse(jsonText) as FormDefinition;
      if (!def.key || typeof def.schema !== 'object') throw new Error('a form needs "key", "title" and "schema"');
      setJsonError(null);
      setDefinition(def);
      const s = fromDefinition(def);
      setSpec(s);
      setDesignerKey((k) => k + 1);
      setDirty(true);
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : String(e));
    }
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
      const saved = await client.models.saveDraft(JSON.stringify(definition, null, 2), model.fileName);
      setDirty(false);
      await refreshModels(saved.key);
      return `Draft of "${saved.name || saved.key}" saved. Screens keep using the published version until you publish.`;
    });

  const publish = async () => {
    const published = await client.forms.publish(definition);
    setDirty(false);
    await Promise.all([refreshModels(published.key), loadForms(true)]);
    setCatalogToken((t) => t + 1);
    return `Published version ${published.version}. The inbox, the Start tab and the case monitor use it from now on.`;
  };

  const create = (title: string, key: string) => {
    setNewOpen(false);
    const def = emptyDefinition(key, title);
    const created: EditorModel = { key, name: title, type: 'FORM', fileName: `${key}.form.json`, status: 'new', version: 0, xml: JSON.stringify(def), hint: NEW_HINT };
    pendingJson.current = created.xml!;
    setModels((prev) => sortModels([...prev, created]));
    setModel(created);
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    let def: FormDefinition;
    try {
      def = JSON.parse(text);
      if (!def.key || typeof def.schema !== 'object') throw new Error('missing "key" or "schema"');
    } catch (e) {
      setNotice({ ok: false, message: `${file.name} is not a form definition (${e instanceof Error ? e.message : String(e)}).` });
      return;
    }
    const existing = models.find((m) => m.key === def.key);
    const opened: EditorModel = existing ? { ...existing, fileName: file.name } : { key: def.key, name: def.title || def.key, type: 'FORM', fileName: file.name, status: 'new', version: 0, hint: NEW_HINT };
    pendingJson.current = text;
    if (existing && existing.key === model.key) {
      setReloadToken((t) => t + 1);
    } else {
      setModels((prev) => (existing ? prev : sortModels([...prev, opened])));
      setModel(opened);
    }
    setTimeout(() => setDirty(true), 300);
    setNotice({ ok: true, message: `${file.name} opened as "${opened.name}". Save a draft or publish to keep it.` });
  };

  const removeModel = (m: EditorModel) =>
    act(async () => {
      await client.models.delete(m.type, m.key);
      setModels((prev) => prev.filter((x) => x.key !== m.key));
      await Promise.all([refreshModels(m.key === model.key ? models.find((x) => x.key !== m.key && x.status !== 'new')?.key : model.key), loadForms(true)]);
      return `"${m.name}" deleted.`;
    });

  const removeDraft = () =>
    act(async () => {
      if (!model.draftId) return;
      await client.models.deleteDraft(model.draftId);
      await refreshModels(model.key);
      setReloadToken((t) => t + 1);
      return model.version ? `Draft discarded; showing published version ${model.version}.` : 'Draft discarded.';
    });

  // Where this form is shown (start of a process, or a task), hence which variables exist there
  const usages = useMemo(() => (spec ? usagesOf(spec.key, catalogs, [...catalogForms.filter((f) => f.key !== spec.key), definition]) : []), [spec, catalogs, catalogForms, definition]);
  const currentUsage = usage && usages.some((u) => u.processKey === usage.processKey && u.elementId === usage.elementId) ? usage : (usages[0] ?? null);
  const catalog = currentUsage ? catalogs.get(currentUsage.processKey) : undefined;
  const availableHere = useMemo(() => (currentUsage?.elementId && catalog ? new Set(catalog.availableAt[currentUsage.elementId] ?? []) : null), [currentUsage, catalog]);
  const observed = useObserved(currentUsage?.processKey ?? null);

  // A field that keeps the whole record of a data source (the counterparty): its first entry is the sample, so
  // calculated fields and rules that read counterparty.internalRating show a real value while designing
  const recordSources = useMemo(() => (spec ? allFields(spec.blocks).filter((f) => f.storeRecord && f.source === 'lookup' && f.lookup).map((f) => ({ name: f.name, lookup: f.lookup as string })) : []), [spec]);
  const recordKey = JSON.stringify(recordSources);
  const [recordSamples, setRecordSamples] = useState<Record<string, Record<string, unknown>>>({});
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      (JSON.parse(recordKey) as { name: string; lookup: string }[]).map(async (s): Promise<[string, Record<string, unknown>] | null> => {
        try {
          const first = (await client.lookups.search(s.lookup, { limit: 1 }))[0];
          return first ? [s.name, fromEntry(first).record ?? {}] : null;
        } catch {
          return null;
        }
      })
    ).then((found) => !cancelled && setRecordSamples(Object.fromEntries(found.filter((f): f is [string, Record<string, unknown>] => f !== null))));
    return () => {
      cancelled = true;
    };
  }, [recordKey]);

  // Sample case data for the canvas: what real cases carried, else a plausible value, else what the author typed.
  // The form's own fields are left empty, so Test mode starts like a real task would.
  const sample = useMemo(() => {
    if (!spec) return {};
    const own = new Set(allFields(spec.blocks).map((f) => f.name));
    const names = new Set<string>(referenced(spec));
    (availableHere ? [...availableHere] : (catalog?.variables.map((v) => v.name) ?? [])).forEach((n) => names.add(n));
    const generated = sampleContext([...names].filter((n) => !own.has(n)));
    observed.forEach((o) => {
      if (!own.has(o.name) && o.sample !== undefined && o.sample !== null) generated[o.name] = o.sample;
    });
    Object.entries(sampleOverrides).forEach(([k, v]) => {
      if (v === undefined) delete generated[k];
      else generated[k] = v;
    });
    return generated;
  }, [spec, availableHere, catalog, observed, sampleOverrides]);

  // What the properties pane evaluates expressions and rules against: the case data plus plausible values for
  // the form's own fields (the first record of a data source, a number, the calculated results), so an author
  // sees "With the sample values: 11,000,000" instead of "nothing" before anyone has filled the form
  const helperScope = useMemo(() => {
    if (!spec) return {};
    const scope: Record<string, unknown> = { ...sample };
    Object.entries(recordSamples).forEach(([k, v]) => (scope[k] = v));
    allFields(spec.blocks)
      .filter((f) => isDataField(f) && (f.type === 'number' || f.type === 'amount'))
      .forEach((f) => {
        const guess = sampleContext([f.name])[f.name];
        if (typeof guess === 'number' && scope[f.name] === undefined) scope[f.name] = guess;
      });
    Object.entries(sampleOverrides).forEach(([k, v]) => {
      if (v !== undefined) scope[k] = v;
    });
    const calculated = applyCalculations(calculationsOf(definition), {}, scope);
    Object.entries(calculated).forEach(([k, v]) => {
      if (sampleOverrides[k] === undefined) scope[k] = v;
    });
    return scope;
  }, [spec, definition, sample, recordSamples, sampleOverrides]);

  const variables: VariableOption[] = useMemo(() => {
    if (!spec) return [];
    const describe = (name: string) => {
      const known = catalog?.variables.find((v) => v.name === name);
      const others = (known?.sources ?? []).filter((s) => !(currentUsage?.elementId && s.elementId === currentUsage.elementId) && !(currentUsage && !currentUsage.elementId && s.kind === 'startForm' && s.elementId === ''));
      return others.length ? `${TYPE_LABELS[known!.type]} · ${SOURCE_LABELS[others[0].kind].toLowerCase()} "${others[0].step}"${others.length > 1 ? ` and ${others.length - 1} more` : ''}` : undefined;
    };
    const out: VariableOption[] = allFields(spec.blocks).map((f) => ({ name: f.name, hint: `field of this form · ${f.label}`, existing: true, available: true, elsewhere: describe(f.name) }));
    (catalog?.variables ?? []).forEach((v) => {
      if (out.some((o) => o.name === v.name)) return;
      const from = v.sources[0] ? `${SOURCE_LABELS[v.sources[0].kind].toLowerCase()} "${v.sources[0].step}"` : 'seen in cases';
      const here = availableHere ? availableHere.has(v.name) : undefined;
      out.push({ name: v.name, hint: `${TYPE_LABELS[v.type]} · ${from}${here === false ? ' · set later' : ''}`, existing: true, available: here });
    });
    observed.filter((o) => !out.some((x) => x.name === o.name)).forEach((o) => out.push({ name: o.name, hint: `seen in ${o.seenIn} of ${o.cases} cases`, existing: true }));
    referenced(spec)
      .filter((n) => !out.some((o) => o.name === n))
      .forEach((n) => out.push({ name: n, hint: 'not set by any step', existing: false }));
    return out;
  }, [spec, catalog, availableHere, observed]);

  /** Puts a new cell at the end of the form */
  const appendCell = (cell: FieldSpec) => spec && change({ ...spec, blocks: insertCell(spec.blocks, cell, { kind: 'between', containerId: null, index: spec.blocks.length }) });

  const formSettings = spec && (
    <Stack spacing={1.5}>
      <TextProp label="Title" value={spec.title} onCommit={(title) => change({ ...spec, title })} />
      <SelectProp
        label="Starts a process"
        value={spec.processKey ?? ''}
        options={processes.map((p) => ({ value: p.key, label: p.name, hint: p.key }))}
        emptyLabel="No, it is a task form"
        onChange={(processKey) => change({ ...spec, processKey: processKey || undefined })}
        helper="A start form appears on the Start tab and its fields become the case's first data."
      />
      <SelectProp
        label="Opens as"
        value={spec.openAs ?? 'panel'}
        options={[
          { value: 'panel', label: 'Side panel', hint: 'Next to the inbox; widened for wide forms' },
          { value: 'page', label: 'Full page', hint: 'For forms designed for a desktop screen' }
        ]}
        onChange={(v) => change({ ...spec, openAs: v === 'page' ? 'page' : undefined })}
      />
      <Autocomplete
        multiple
        freeSolo
        size="small"
        options={variables.filter((v) => !allFields(spec.blocks).some((f) => f.name === v.name)).map((v) => v.name)}
        value={spec.context}
        onChange={(_, v) => change({ ...spec, context: v.map((s) => s.trim()).filter(Boolean) })}
        renderValue={(selected, getTagProps) => selected.map((option, index) => <Chip {...getTagProps({ index })} key={option} label={option} size="small" sx={{ fontFamily: 'monospace', fontSize: 12 }} />)}
        renderInput={(params) => <TextField {...params} label="Case details above the form" helperText="Case variables shown read-only at the top. For more control place a Case details or Read-only value block in the layout." />}
      />
      <Typography variant="caption" color="text.secondary">
        {allFields(spec.blocks).length} fields · {allCells(spec.blocks).filter((c) => !isDataField(c)).length} display blocks. Select anything on the canvas to edit it; Delete removes it, Ctrl+Z undoes.
      </Typography>
    </Stack>
  );

  return (
    <EditorFrame
      permission="EDIT_FORMS"
      title={model.name}
      hint={model.hint + (model.hint.endsWith('.') ? ' ' : '. ') + 'What you build here is what people see in the inbox and on the Start tab.'}
      status={
        <>
          <Chip size="small" label={statusLabel(model).replace('Deployed', 'Published').replace('deployed', 'published')} color={model.status === 'draft' ? 'warning' : model.status === 'deployed' ? 'success' : 'default'} variant="outlined" />
          {dirty && <Chip size="small" label="unsaved changes" color="warning" />}
        </>
      }
      onDeploy={publish}
      deployLabel="Publish"
      notice={notice}
      actions={
        <>
          <ModelPicker label="Form" models={models} value={model} onChange={setModel} isDirty={() => dirty} deletable={(m) => can('DELETE_MODELS') && !m.xml && m.status !== 'new'} onDelete={removeModel} caption={(m) => statusLabel(m).replace('Deployed', 'Published').replace('deployed', 'published')} />
          <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)}>
            <ToggleButton value="design" disabled={!spec}>
              Design
            </ToggleButton>
            <ToggleButton value="json">JSON</ToggleButton>
          </ToggleButtonGroup>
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
              <ListItemText primary="Import a form file…" secondary="JSON, made here or elsewhere" />
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                downloadText(model.fileName, JSON.stringify(definition, null, 2), 'application/json');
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
              <ListItemText primary="Discard draft" secondary="Back to the published version" />
            </MenuItem>
          </Menu>
          <input
            ref={fileInput}
            type="file"
            accept=".json"
            hidden
            data-testid="import-form"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) importFile(file);
            }}
          />
          <Button variant="outlined" onClick={save} disabled={!editable} sx={{ whiteSpace: 'nowrap' }}>
            Save draft
          </Button>
        </>
      }
    >
      {mode === 'json' || !spec ? (
        <Box sx={{ height: '100%', overflow: 'auto', p: 2 }}>
          <Stack spacing={1}>
            {!spec && (
              <Typography variant="caption" color="text.secondary">
                This form uses settings the designer does not offer; edit it as JSON.
              </Typography>
            )}
            <TextField
              multiline
              minRows={24}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              onBlur={applyJson}
              error={Boolean(jsonError)}
              helperText={jsonError ?? 'JSON Schema (schema) plus display hints (uiSchema: layout, widgets, rules). Changes apply when you leave the box.'}
              slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 12.5 } } }}
              data-testid="form-json"
            />
          </Stack>
        </Box>
      ) : (
        <Designer
          key={`${model.key}-${designerKey}`}
          spec={spec}
          definition={definition}
          onChange={change}
          sampleContext={sample}
          helperScope={helperScope}
          variables={variables}
          formSettings={formSettings}
          bottomPanelLabel={`Variables${catalog ? ` (${catalog.variables.length})` : ''}`}
          bottomPanelOpen={variablesOpen}
          onToggleBottomPanel={() => setVariablesOpen((o) => !o)}
          bottomPanel={
            <VariablesPanel
              spec={spec}
              definition={definition}
              catalogs={catalogs}
              forms={catalogForms}
              loading={catalogLoading}
              usage={currentUsage}
              onUsage={setUsage}
              observed={observed}
              samples={sample}
              onSample={(name, value) => setSampleOverrides((o) => ({ ...o, [name]: value }))}
              onAddDisplay={(name) => appendCell({ id: nextId('d'), name: nextId('d'), label: '', type: 'display', required: false, span: GRID / 2, variable: name })}
              onAddCaseDetail={(name) => !spec.context.includes(name) && change({ ...spec, context: [...spec.context, name] })}
              onAddField={(name, type) => {
                const fieldType = fieldTypeFor(type);
                appendCell({ id: nextId('f'), name, label: labelOf(name), type: fieldType, required: false, span: defaultSpan(fieldType), ...(fieldType === 'multiselect' ? { options: [] } : {}) });
              }}
            />
          }
        />
      )}
      <NewModelDialog open={newOpen} kind="form" existingKeys={models.map((m) => m.key)} onClose={() => setNewOpen(false)} onCreate={create} />
    </EditorFrame>
  );
}
