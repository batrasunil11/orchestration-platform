// The form builder: fields on the left, a live preview on the right; drafts and publishing through the
// registry like every other model. Definitions the builder cannot represent are edited as JSON.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { EditorFrame, type Notice } from '../modeler/EditorFrame';
import { ModelPicker } from '../modeler/ModelPicker';
import { NewModelDialog } from '../modeler/NewModelDialog';
import { mergeModels, statusLabel, type EditorModel } from '../modeler/editorModels';
import { downloadText } from '../modeler/templates';
import { SelectProp, TextProp } from '../modeler/properties/fields';
import { deleteDraft, listModels, saveDraft, workingCopy } from '../api/models';
import { publishForm } from '../api/forms';
import { ALL_FORMS, ALL_PROCESSES, type FormDefinition } from '../usecases/catalog';
import { TaskForm } from '.';
import { loadForms } from './formsStore';
import { DEFAULT_COLUMNS, effectiveSpan, FIELD_TYPES, fieldNameFrom, fromDefinition, isDataField, sampleContext, toDefinition, type FieldSpec, type FieldType, type FormSpec } from './fieldModel';
import { MAX_COLUMNS } from './layout';

const PREVIEW_WIDTHS = { desktop: 1000, tablet: 700, phone: 400 } as const;
type PreviewWidth = keyof typeof PREVIEW_WIDTHS;
import { FieldEditor } from './FieldEditor';

interface FormsPageProps {
  /** Form to open first (for example from the Models page) */
  initialKey?: string;
}

const LOCAL = ALL_FORMS.map((f) => ({ key: f.key, name: f.title, fileName: `${f.key}.form.json`, xml: JSON.stringify(f, null, 2), hint: 'Demo form.' }));
const NEW_HINT = 'Add fields, watch the preview, save a draft as you go, publish when it is ready.';

const emptyDefinition = (key: string, title: string): FormDefinition => ({ key, title, context: [], schema: { type: 'object', properties: {} }, uiSchema: {} });

export function FormsPage({ initialKey }: FormsPageProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingJson = useRef<string | null>(null);
  const [models, setModels] = useState<EditorModel[]>(() => mergeModels('FORM', LOCAL, []));
  const [model, setModel] = useState<EditorModel>(() => models.find((m) => m.key === initialKey) ?? models.find((m) => m.key === ALL_FORMS[0].key) ?? models[0]);
  const [reloadToken, setReloadToken] = useState(0);
  const [definition, setDefinition] = useState<FormDefinition>(() => emptyDefinition(model.key, model.name));
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [mode, setMode] = useState<'fields' | 'json'>('fields');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number>(-1);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  // Tablet width leaves room for the builder; desktop is one click away for 3- and 4-column forms
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>('tablet');
  const [processes, setProcesses] = useState<{ key: string; name: string }[]>(ALL_PROCESSES.map((p) => ({ key: p.key, name: p.name })));

  const refreshModels = useCallback(async (selectKey?: string) => {
    const registry = await listModels().catch(() => []);
    const merged = mergeModels('FORM', LOCAL, registry);
    const unsaved = (prev: EditorModel[]) =>
      prev.filter((m) => !merged.some((r) => r.key === m.key)).map((m) => ({ ...m, status: 'new' as const, draftId: undefined }));
    setModels((prev) => [...merged, ...unsaved(prev)].sort((a, b) => a.name.localeCompare(b.name)));
    setModel((prev) => merged.find((m) => m.key === (selectKey ?? prev.key)) ?? unsaved([prev])[0]);
    const byKey = new Map(ALL_PROCESSES.map((p) => [p.key, { key: p.key, name: p.name }]));
    registry.filter((m) => m.type === 'BPMN' && m.status !== 'DRAFT').forEach((m) => byKey.set(m.key, { key: m.key, name: m.name }));
    setProcesses([...byKey.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }, []);

  useEffect(() => {
    refreshModels(initialKey);
  }, [refreshModels, initialKey]);

  /** Puts a definition in the editor: builder when it can be represented, JSON otherwise */
  const open = useCallback((def: FormDefinition) => {
    setDefinition(def);
    const s = fromDefinition(def);
    setSpec(s);
    setMode(s ? 'fields' : 'json');
    setJsonText(JSON.stringify(def, null, 2));
    setJsonError(null);
    setSelected(s && s.fields.length ? 0 : -1);
    setPreview(null);
    setDirty(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let json = pendingJson.current;
      pendingJson.current = null;
      if (!json) {
        const copy = await workingCopy('FORM', model.key).catch(() => null);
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

  const change = (next: FormSpec) => {
    setSpec(next);
    const def = toDefinition(next);
    setDefinition(def);
    setJsonText(JSON.stringify(def, null, 2));
    setDirty(true);
  };

  const applyJson = () => {
    try {
      const def = JSON.parse(jsonText) as FormDefinition;
      if (!def.key || typeof def.schema !== 'object') throw new Error('a form needs "key", "title" and "schema"');
      setJsonError(null);
      setDefinition(def);
      const s = fromDefinition(def);
      setSpec(s);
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
      const saved = await saveDraft(JSON.stringify(definition, null, 2), model.fileName);
      setDirty(false);
      await refreshModels(saved.key);
      return `Draft of "${saved.name || saved.key}" saved. Screens keep using the published version until you publish.`;
    });

  const publish = async () => {
    const published = await publishForm(definition);
    setDirty(false);
    await Promise.all([refreshModels(published.key), loadForms(true)]);
    return `Published version ${published.version}. The inbox, the Start tab and the case monitor use it from now on.`;
  };

  const create = (title: string, key: string) => {
    setNewOpen(false);
    const def = emptyDefinition(key, title);
    const created: EditorModel = { key, name: title, type: 'FORM', fileName: `${key}.form.json`, status: 'new', version: 0, xml: JSON.stringify(def), hint: NEW_HINT };
    pendingJson.current = created.xml!;
    setModels((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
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
      setModels((prev) => (existing ? prev : [...prev, opened].sort((a, b) => a.name.localeCompare(b.name))));
      setModel(opened);
    }
    setTimeout(() => setDirty(true), 300);
    setNotice({ ok: true, message: `${file.name} opened as "${opened.name}". Save a draft or publish to keep it.` });
  };

  const removeDraft = () =>
    act(async () => {
      if (!model.draftId) return;
      await deleteDraft(model.draftId);
      await refreshModels(model.key);
      setReloadToken((t) => t + 1);
      return model.version ? `Draft discarded; showing published version ${model.version}.` : 'Draft discarded.';
    });

  /** Adds a field of a type at a position (end by default); the name follows the label until edited by hand */
  const addField = (type: FieldType, at?: number) => {
    if (!spec) return;
    const n = spec.fields.length + 1;
    const label = type === 'section' ? 'New section' : `${FIELD_TYPES.find((t) => t.value === type)!.label} ${n}`;
    const field: FieldSpec = {
      name: type === 'section' ? `section${n}` : fieldNameFrom(label),
      label,
      type,
      required: false,
      options: type === 'select' || type === 'multiselect' ? [{ value: 'OPTION_A', label: 'Option A' }, { value: 'OPTION_B', label: 'Option B' }] : undefined,
      columns: type === 'table' ? DEFAULT_COLUMNS : undefined
    };
    const index = at === undefined ? spec.fields.length : Math.min(at, spec.fields.length);
    const fields = [...spec.fields];
    fields.splice(index, 0, field);
    change({ ...spec, fields });
    setSelected(index);
  };

  const move = (index: number, delta: number) => moveTo(index, index + delta);

  /** Moves a field so it lands at the given position */
  const moveTo = (from: number, to: number) => {
    if (!spec) return;
    const fields = [...spec.fields];
    if (from < 0 || from >= fields.length || to < 0 || to > fields.length) return;
    const [field] = fields.splice(from, 1);
    const target = to > from ? to - 1 : to;
    fields.splice(target, 0, field);
    change({ ...spec, fields });
    setSelected(target);
  };

  // Native drag and drop: a type from the palette drops as a new field, a field drops to a new position
  const dragType = (type: FieldType) => (e: React.DragEvent) => {
    e.dataTransfer.setData('text/field-type', type);
    e.dataTransfer.effectAllowed = 'copy';
  };
  const dragField = (index: number) => (e: React.DragEvent) => {
    e.dataTransfer.setData('text/field-index', String(index));
    e.dataTransfer.effectAllowed = 'move';
  };
  const dropAt = (index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    const type = e.dataTransfer.getData('text/field-type') as FieldType;
    const from = e.dataTransfer.getData('text/field-index');
    if (type) addField(type, index);
    else if (from !== '') moveTo(Number(from), index);
  };
  const allowDrop = (index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(index);
  };

  const remove = (index: number) => {
    if (!spec) return;
    change({ ...spec, fields: spec.fields.filter((_, i) => i !== index) });
    setSelected(-1);
  };

  const previewContext = useMemo(() => sampleContext(definition.context ?? []), [definition.context]);

  return (
    <EditorFrame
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
          <ModelPicker label="Form" models={models} value={model} onChange={setModel} caption={(m) => statusLabel(m).replace('Deployed', 'Published').replace('deployed', 'published')} />
          <Button variant="outlined" onClick={() => setNewOpen(true)}>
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
          <Button variant="outlined" onClick={save} sx={{ whiteSpace: 'nowrap' }}>
            Save draft
          </Button>
        </>
      }
    >
      <Box sx={{ display: 'flex', height: '100%' }}>
        <Box sx={{ flex: 1, minWidth: 0, overflow: 'auto', p: 2 }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)}>
                <ToggleButton value="fields" disabled={!spec}>
                  Fields
                </ToggleButton>
                <ToggleButton value="json">JSON</ToggleButton>
              </ToggleButtonGroup>
              {!spec && (
                <Typography variant="caption" color="text.secondary">
                  This form uses settings the builder does not offer; edit it as JSON.
                </Typography>
              )}
            </Stack>

            {mode === 'json' ? (
              <Stack spacing={1}>
                <TextField
                  multiline
                  minRows={24}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  onBlur={applyJson}
                  error={Boolean(jsonError)}
                  helperText={jsonError ?? 'JSON Schema (schema) plus display hints (uiSchema). Changes apply when you leave the box.'}
                  slotProps={{ input: { sx: { fontFamily: 'monospace', fontSize: 12.5 } } }}
                  data-testid="form-json"
                />
              </Stack>
            ) : (
              spec && (
                <>
                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <Stack spacing={1.5}>
                      <Typography variant="subtitle2">Form</Typography>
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
                        label="Columns on large screens"
                        value={String(spec.columns ?? 1)}
                        options={Array.from({ length: MAX_COLUMNS }, (_, i) => i + 1).map((n) => ({ value: String(n), label: n === 1 ? '1 column' : `${n} columns` }))}
                        onChange={(v) => change({ ...spec, columns: Number(v) })}
                        helper="Each field then chooses how many columns it takes. Medium screens show at most 2 columns, small screens 1."
                      />
                      <TextProp
                        label="Case details shown read-only above the fields"
                        value={spec.context.join(', ')}
                        onCommit={(v) =>
                          change({
                            ...spec,
                            context: v
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          })
                        }
                        helper="Comma-separated field names, for example legalName, riskRating."
                        mono
                      />
                    </Stack>
                  </Paper>

                  <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ alignItems: 'flex-start' }}>
                    <Paper variant="outlined" sx={{ flex: 1, minWidth: 280, width: '100%' }}>
                      <Box sx={{ px: 2, pt: 1.5 }}>
                        <Typography variant="subtitle2">Controls</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                          Click one to add it, or drag it into the list. Drag fields to reorder.
                        </Typography>
                        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="field-palette">
                          {FIELD_TYPES.map((t) => (
                            <Chip key={t.value} label={t.label} size="small" variant="outlined" clickable title={t.description} draggable onDragStart={dragType(t.value)} onClick={() => addField(t.value)} />
                          ))}
                        </Stack>
                      </Box>
                      <Typography variant="subtitle2" sx={{ px: 2, pt: 2 }}>
                        Fields
                      </Typography>
                      <List dense data-testid="field-list" onDragOver={allowDrop(spec.fields.length)} onDrop={dropAt(spec.fields.length)} sx={{ minHeight: 56 }}>
                        {spec.fields.map((f, i) => (
                          <div
                            key={`${f.name}-${i}`}
                            draggable
                            onDragStart={dragField(i)}
                            onDragOver={allowDrop(i)}
                            onDragLeave={() => setDragOver(null)}
                            onDrop={dropAt(i)}
                            style={{ borderTop: `2px solid ${dragOver === i ? '#005daa' : 'transparent'}` }}
                          >
                            <ListItemButton selected={i === selected} onClick={() => setSelected(i)} sx={{ cursor: 'grab' }}>
                              <ListItemText
                                primary={
                                  <span style={f.type === 'section' ? { fontWeight: 600 } : undefined}>
                                    {f.label}
                                    {f.required && ' *'}
                                  </span>
                                }
                                secondary={
                                  f.type === 'section'
                                    ? 'section'
                                    : `${f.name} · ${FIELD_TYPES.find((t) => t.value === f.type)?.label ?? f.type}${
                                        (spec.columns ?? 1) > 1
                                          ? ` · ${effectiveSpan(f, spec.columns ?? 1) >= (spec.columns ?? 1) ? 'full width' : `${effectiveSpan(f, spec.columns ?? 1)} of ${spec.columns} columns`}`
                                          : ''
                                      }${f.showWhen ? ` · only when ${f.showWhen.field} = ${f.showWhen.equals}` : ''}`
                                }
                              />
                              <IconButton size="small" aria-label={`move ${f.name} up`} disabled={i === 0} onClick={(e) => (e.stopPropagation(), move(i, -1))}>
                                <ArrowUpwardIcon fontSize="inherit" />
                              </IconButton>
                              <IconButton size="small" aria-label={`move ${f.name} down`} disabled={i === spec.fields.length - 1} onClick={(e) => (e.stopPropagation(), move(i, 2))}>
                                <ArrowDownwardIcon fontSize="inherit" />
                              </IconButton>
                              <IconButton size="small" aria-label={`remove ${f.name}`} onClick={(e) => (e.stopPropagation(), remove(i))}>
                                <DeleteOutlineIcon fontSize="inherit" />
                              </IconButton>
                            </ListItemButton>
                          </div>
                        ))}
                        {spec.fields.length === 0 && (
                          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 2, borderTop: `2px solid ${dragOver === 0 ? '#005daa' : 'transparent'}` }}>
                            No fields yet. Click or drag a control above.
                          </Typography>
                        )}
                      </List>
                    </Paper>
                    <Paper variant="outlined" sx={{ flex: 1, minWidth: 300, width: '100%', p: 2 }} data-testid="field-editor">
                      {selected >= 0 && spec.fields[selected] ? (
                        <FieldEditor
                          key={`${selected}-${spec.fields[selected].name}`}
                          field={spec.fields[selected]}
                          others={spec.fields.filter((f, i) => i !== selected && isDataField(f))}
                          columns={spec.columns ?? 1}
                          onChange={(field) => change({ ...spec, fields: spec.fields.map((f, i) => (i === selected ? field : f)) })}
                        />
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          Select a field to change its settings.
                        </Typography>
                      )}
                    </Paper>
                  </Stack>
                </>
              )
            )}
          </Stack>
        </Box>

        <Box sx={{ width: PREVIEW_WIDTHS[previewWidth] + 32, flexShrink: 0, borderLeft: 1, borderColor: 'divider', overflow: 'auto', p: 2, bgcolor: 'background.default', transition: 'width 0.2s' }} data-testid="form-preview">
          <Stack direction="row" sx={{ alignItems: 'center' }}>
            <Typography variant="overline" color="primary" sx={{ flexGrow: 1 }}>
              Preview
            </Typography>
            <ToggleButtonGroup size="small" exclusive value={previewWidth} onChange={(_, v) => v && setPreviewWidth(v)} aria-label="preview width">
              <ToggleButton value="desktop">Desktop</ToggleButton>
              <ToggleButton value="tablet">Tablet</ToggleButton>
              <ToggleButton value="phone">Phone</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          <Paper variant="outlined" sx={{ p: 2, mt: 1, width: PREVIEW_WIDTHS[previewWidth] - 32 }}>
            <Typography variant="subtitle1" gutterBottom>
              {definition.title}
            </Typography>
            <TaskForm key={JSON.stringify(definition)} form={definition} context={previewContext} submitLabel="Submit (preview)" onSubmit={setPreview} />
          </Paper>
          {preview && (
            <Alert severity="info" sx={{ mt: 2 }} onClose={() => setPreview(null)}>
              <Typography variant="caption" sx={{ display: 'block', mb: 0.5 }}>
                These values would become case data:
              </Typography>
              <Box component="pre" sx={{ m: 0, fontSize: 12, whiteSpace: 'pre-wrap' }} data-testid="preview-values">
                {JSON.stringify(preview, null, 2)}
              </Box>
            </Alert>
          )}
        </Box>
      </Box>
      <NewModelDialog open={newOpen} kind="form" existingKeys={models.map((m) => m.key)} onClose={() => setNewOpen(false)} onCreate={create} />
    </EditorFrame>
  );
}
