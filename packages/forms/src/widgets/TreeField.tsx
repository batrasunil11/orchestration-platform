// Hierarchy tree (MUI X Tree View): pick one node or several (tick boxes) from a hierarchy that
// comes from a lookup (books and desks, legal entities), a case variable (items with value, label and
// parent, or nested children) or options typed in the builder (value | label | parent).
import { useMemo } from 'react';
import { Box, FormHelperText, Typography } from '@mui/material';
import { RichTreeView, type TreeViewDefaultItemModelProperties as TreeViewBaseItem } from '@mui/x-tree-view';
import type { FieldProps } from '@rjsf/utils';
import type { PlatformFormContext } from '../formContext';
import { useOptions, type SourceOptions } from './options';

interface Flat {
  value: string;
  label: string;
  parent?: string | null;
}

/** Nested items from a flat list with parents */
export function buildTree(flat: Flat[]): TreeViewBaseItem[] {
  const byParent = new Map<string | null, Flat[]>();
  const ids = new Set(flat.map((f) => f.value));
  flat.forEach((f) => {
    const parent = f.parent && ids.has(f.parent) ? f.parent : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), f]);
  });
  const build = (parent: string | null): TreeViewBaseItem[] => (byParent.get(parent) ?? []).map((f) => ({ id: f.value, label: f.label, children: build(f.value) }));
  return build(null);
}

/** Nested "children" arrays in a variable become parents */
function nestedChildren(value: unknown): Flat[] {
  if (!Array.isArray(value)) return [];
  const out: Flat[] = [];
  const walk = (items: unknown[], parent: string | null) =>
    items.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const o = item as Record<string, unknown>;
      const v = o.value ?? o.id ?? o.code ?? o.key;
      if (v === undefined || !Array.isArray(o.children)) return;
      o.children.forEach((c) => {
        if (c && typeof c === 'object') {
          const child = c as Record<string, unknown>;
          const cv = child.value ?? child.id;
          if (cv !== undefined) out.push({ value: String(cv), label: String(child.label ?? child.name ?? cv), parent: String(v) });
        }
      });
      walk(o.children, String(v));
    });
  walk(value, parent0);
  return out;
}
const parent0: string | null = null;

const allIds = (items: TreeViewBaseItem[]): string[] => items.flatMap((i) => [i.id, ...allIds(i.children ?? [])]);

export function TreeField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as SourceOptions & { multiple?: boolean; expandAll?: boolean; parents?: Record<string, string> };
  const multiple = schema.type === 'array' || options.multiple === true;
  const source = options.source ?? 'options';
  const itemSchema = (multiple ? (schema.items as Record<string, unknown> | undefined) : (schema as Record<string, unknown>)) ?? {};
  const { options: loaded, loading, missing } = useOptions({ ...options, schema: itemSchema, scope: ctx?.scope ?? {}, all: true, limit: 500 });

  const items = useMemo(() => {
    const flat: Flat[] = loaded.map((o) => ({ value: o.value, label: o.label, parent: o.parent ?? (source === 'options' ? (options.parents?.[o.value] ?? null) : null) }));
    if (source === 'variable') flat.push(...nestedChildren(ctx?.scope[options.variable ?? '']).filter((c) => !flat.some((f) => f.value === c.value)));
    return buildTree(flat);
  }, [loaded, source, options.parents, options.variable, ctx?.scope]);

  const selected = multiple ? (Array.isArray(formData) ? (formData as unknown[]).map(String) : []) : formData === undefined || formData === null ? null : String(formData);
  const locked = Boolean(disabled || readonly);
  const label = typeof schema.title === 'string' ? schema.title : fieldPathId.$id;
  const expanded = useMemo(() => (options.expandAll === false ? [] : allIds(items)), [items, options.expandAll]);

  return (
    <Box id={fieldPathId.$id} data-testid={`tree-${fieldPathId.$id}`}>
      <Typography variant="body2" color={rawErrors?.length ? 'error' : 'text.secondary'} sx={{ mb: 0.5 }}>
        {label}
        {required && ' *'}
      </Typography>
      <Box sx={{ border: 1, borderColor: rawErrors?.length ? 'error.main' : 'divider', borderRadius: 1, p: 0.5, maxHeight: 320, overflow: 'auto', opacity: locked ? 0.7 : 1, pointerEvents: locked ? 'none' : undefined }}>
        {items.length === 0 ? (
          <Typography variant="caption" color="text.secondary" sx={{ p: 1, display: 'block' }}>
            {missing.length ? `Choose ${missing.map((m) => (options.params?.[m] ?? m).split('.')[0]).join(', ')} first` : loading ? 'Loading…' : source === 'lookup' ? `Nothing in the lookup "${options.lookup}" (is the engine running?)` : 'Nothing to choose from.'}
          </Typography>
        ) : multiple ? (
          <RichTreeView items={items} multiSelect checkboxSelection selectedItems={selected as string[]} defaultExpandedItems={expanded} onSelectedItemsChange={(_, ids) => onChange(ids.length ? ids : undefined, fieldPathId.path)} />
        ) : (
          <RichTreeView items={items} selectedItems={selected as string | null} defaultExpandedItems={expanded} onSelectedItemsChange={(_, id) => onChange(id ?? undefined, fieldPathId.path)} />
        )}
      </Box>
      {rawErrors?.length ? <FormHelperText error>{rawErrors[0]}</FormHelperText> : null}
    </Box>
  );
}
