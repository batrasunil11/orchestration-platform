// Where a choice control's options come from, shared by the drop-down, the autocomplete, the tree and
// the choice columns of a table: a list typed in the builder (the schema's enum/oneOf), a case variable
// holding the options, or a lookup served by the engine, searched as you type and, when its URL has
// placeholders, fed with parameters from the case or other fields (dependent drop-downs).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LookupEntry, LookupInfo } from '@orchestration/client';
import { useClient } from '../provider';

export interface Option {
  value: string;
  label: string;
  hint?: string;
  parent?: string | null;
  /** The whole record for lookup entries ({ value, label, ...fields of the API's item }) */
  record?: Record<string, unknown>;
}

export interface SourceOptions {
  source?: string;
  variable?: string;
  lookup?: string;
  /** Lookup parameter -> name (or dotted path) of the variable or field that fills it */
  params?: Record<string, string>;
}

/** Reads a dotted path ("counterparty.value") out of the scope */
export const pathValue = (scope: Record<string, unknown>, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), scope);

export function optionsFromSchema(schema: Record<string, unknown>): Option[] {
  if (Array.isArray(schema.enum)) return (schema.enum as unknown[]).map((v) => ({ value: String(v), label: String(v) }));
  if (Array.isArray(schema.oneOf)) return (schema.oneOf as { const?: unknown; title?: string }[]).filter((o) => 'const' in o).map((o) => ({ value: String(o.const), label: String(o.title ?? o.const) }));
  return [];
}

export function optionsFromVariable(value: unknown): Option[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): Option | null => {
      if (item === null || item === undefined) return null;
      if (typeof item !== 'object') return { value: String(item), label: String(item) };
      const o = item as Record<string, unknown>;
      const v = o.value ?? o.id ?? o.code ?? o.key;
      const l = o.label ?? o.name ?? o.title ?? v;
      if (v === undefined) return null;
      return { value: String(v), label: String(l), hint: typeof o.hint === 'string' ? o.hint : undefined, parent: typeof o.parent === 'string' ? o.parent : null, record: o };
    })
    .filter((o): o is Option => o !== null);
}

export const fromEntry = (e: LookupEntry): Option => ({
  value: e.value,
  label: e.label,
  parent: e.parent,
  hint: e.data && typeof e.data.country === 'string' ? String(e.data.country) : undefined,
  record: { value: e.value, label: e.label, ...(e.data ?? {}) }
});

/** The lookups that exist, loaded once per page */
export function useLookupInfos(): LookupInfo[] {
  const client = useClient();
  const [infos, setInfos] = useState<LookupInfo[]>([]);
  useEffect(() => {
    let cancelled = false;
    client.lookups.list().then((l) => !cancelled && setInfos(l));
    return () => {
      cancelled = true;
    };
  }, [client]);
  return infos;
}

/** Values for a lookup's parameters from the scope: each parameter maps to a variable (default: the same name) */
export function paramValues(info: LookupInfo | undefined, mapping: Record<string, string> | undefined, scope: Record<string, unknown>): { values: Record<string, string>; missing: string[] } {
  const values: Record<string, string> = {};
  const missing: string[] = [];
  (info?.parameters ?? []).forEach((p) => {
    const v = pathValue(scope, mapping?.[p] ?? p);
    if (v === undefined || v === null || v === '') missing.push(p);
    else values[p] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
  return { values, missing };
}

export interface UseOptionsArgs extends SourceOptions {
  schema: Record<string, unknown>;
  scope: Record<string, unknown>;
  /** Text typed so far (lookups that search remotely) */
  typed?: string;
  /** Stored values whose labels are needed */
  stored?: string[];
  /** Load the whole lookup (hierarchies, drop-downs) instead of searching */
  all?: boolean;
  limit?: number;
}

export interface UseOptionsResult {
  options: Option[];
  loading: boolean;
  /** Parameters of the lookup that have no value yet (a dependent drop-down waiting for its parent) */
  missing: string[];
  info?: LookupInfo;
}

/** The options of a control for the current scope and text, from whichever source it names */
export function useOptions({ source = 'options', variable, lookup, params, schema, scope, typed = '', stored = [], all = false, limit }: UseOptionsArgs): UseOptionsResult {
  const client = useClient();
  const infos = useLookupInfos();
  const info = lookup ? infos.find((i) => i.name === lookup) : undefined;
  const [remote, setRemote] = useState<Option[]>([]);
  const [resolved, setResolved] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number | null>(null);

  const local = useMemo(() => (source === 'variable' ? optionsFromVariable(pathValue(scope, variable ?? '')) : source === 'options' ? optionsFromSchema(schema) : []), [source, variable, scope, schema]);
  const { values: paramsNow, missing } = paramValues(info, params, scope);
  const paramsKey = JSON.stringify(paramsNow);

  // Lookups: search as you type (debounced); a change of a parameter reloads
  useEffect(() => {
    if (source !== 'lookup' || !lookup) return;
    if (missing.length) {
      setRemote([]);
      return;
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLoading(true);
      client.lookups
        .search(lookup, { q: typed, limit: limit ?? (all ? 500 : 25), all, params: JSON.parse(paramsKey) })
        .then((entries) => setRemote(entries.map(fromEntry)))
        .finally(() => setLoading(false));
    }, typed ? 200 : 0);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [client, source, lookup, typed, all, limit, paramsKey, missing.length]);

  // Stored values of a lookup get their labels once
  const storedKey = stored.join('\u0000');
  useEffect(() => {
    if (source !== 'lookup' || !lookup || !stored.length) return;
    const unknown = stored.filter((v) => !resolved.some((o) => o.value === v) && !remote.some((o) => o.value === v));
    if (!unknown.length) return;
    client.lookups.search(lookup, { values: unknown, params: JSON.parse(paramsKey) }).then((entries) => setResolved((r) => [...r, ...entries.map(fromEntry).filter((o) => unknown.includes(o.value) && !r.some((x) => x.value === o.value))]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, source, lookup, storedKey, remote, paramsKey]);

  const options = source === 'lookup' ? [...remote, ...resolved.filter((r) => !remote.some((o) => o.value === r.value))] : local;
  return { options, loading, missing, info };
}
