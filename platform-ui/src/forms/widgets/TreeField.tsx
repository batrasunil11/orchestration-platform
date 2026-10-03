// Hierarchy tree (MUI X Tree View): pick one node or several (tick boxes) from a hierarchy that
// comes from a lookup (books and desks, legal entities), a case variable (items with value, label and
// parent, or nested children) or options typed in the builder (value | label | parent).
import { useEffect, useMemo, useState } from 'react';
import { Box, FormHelperText, Typography } from '@mui/material';
import { RichTreeView, type TreeViewDefaultItemModelProperties as TreeViewBaseItem } from '@mui/x-tree-view';
import type { FieldProps } from '@rjsf/utils';
import { searchLookup } from '../../api/lookups';
import type { PlatformFormContext } from '../formContext';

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

function fromVariable(value: unknown): Flat[] {
  if (!Array.isArray(value)) return [];
  const out: Flat[] = [];
  const walk = (items: unknown[], parent: string | null) =>
    items.forEach((item) => {
      if (!item || typeof item !== 'object') {
        if (item !== null && item !== undefined) out.push({ value: String(item), label: String(item), parent });
        return;
      }
      const o = item as Record<string, unknown>;
      const v = o.value ?? o.id ?? o.code ?? o.key;
      if (v === undefined) return;
      out.push({ value: String(v), label: String(o.label ?? o.name ?? o.title ?? v), parent: typeof o.parent === 'string' ? o.parent : parent });
      if (Array.isArray(o.children)) walk(o.children, String(v));
    });
  walk(value, null);
  return out;
}

function fromSchema(schema: Record<string, unknown>, parents: Record<string, string> | undefined): Flat[] {
  const list = Array.isArray(schema.enum) ? (schema.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) })) : Array.isArray(schema.oneOf) ? (schema.oneOf as { const: unknown; title?: string }[]).map((o) => ({ value: String(o.const), label: String(o.title ?? o.const) })) : [];
  return list.map((o) => ({ ...o, parent: parents?.[o.value] ?? null }));
}

const allIds = (items: TreeViewBaseItem[]): string[] => items.flatMap((i) => [i.id, ...allIds(i.children ?? [])]);

export function TreeField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as { source?: string; variable?: string; lookup?: string; multiple?: boolean; expandAll?: boolean; parents?: Record<string, string> };
  const multiple = schema.type === 'array' || options.multiple === true;
  const source = options.source ?? 'options';
  const [remote, setRemote] = useState<Flat[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (source !== 'lookup' || !options.lookup) return;
    let cancelled = false;
    searchLookup(options.lookup, { limit: 500, all: true }).then((entries) => {
      if (cancelled) return;
      setRemote(entries.map((e) => ({ value: e.value, label: e.label, parent: e.parent })));
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [source, options.lookup]);

  const items = useMemo(() => {
    const itemSchema = (multiple ? (schema.items as Record<string, unknown> | undefined) : (schema as Record<string, unknown>)) ?? {};
    const flat = source === 'lookup' ? remote : source === 'variable' ? fromVariable(ctx?.scope[options.variable ?? '']) : fromSchema(itemSchema, options.parents);
    return buildTree(flat);
  }, [source, remote, ctx?.scope, options.variable, options.parents, schema, multiple]);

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
            {source === 'lookup' && !loaded ? 'Loading…' : source === 'lookup' ? `Nothing in the lookup "${options.lookup}" (is the engine running?)` : 'Nothing to choose from.'}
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
