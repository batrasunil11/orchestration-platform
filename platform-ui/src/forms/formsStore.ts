// The forms the screens use: published forms from the platform, with the bundled demo forms as the
// fallback for keys that were never published. One shared cache; screens re-read it when they mount.
import { useCallback, useEffect, useState } from 'react';
import { listForms } from '../api/forms';
import { ALL_FORMS, type FormDefinition } from '../usecases/catalog';

let cache: FormDefinition[] = ALL_FORMS;
let loaded = false;
let inflight: Promise<FormDefinition[]> | null = null;

export function mergeForms(bundled: FormDefinition[], published: FormDefinition[]): FormDefinition[] {
  const byKey = new Map(bundled.map((f) => [f.key, f]));
  published.forEach((f) => byKey.set(f.key, f));
  return [...byKey.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function loadForms(force = false): Promise<FormDefinition[]> {
  if (loaded && !force) return Promise.resolve(cache);
  if (!inflight) {
    inflight = listForms()
      .then((published) => {
        cache = mergeForms(ALL_FORMS, published);
        loaded = true;
        return cache;
      })
      .catch(() => cache)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useForms() {
  const [forms, setForms] = useState<FormDefinition[]>(cache);
  const refresh = useCallback(async () => setForms(await loadForms(true)), []);
  useEffect(() => {
    let cancelled = false;
    loadForms().then((f) => !cancelled && setForms(f));
    return () => {
      cancelled = true;
    };
  }, []);
  const byKey = useCallback((key: string | null | undefined) => forms.find((f) => f.key === key), [forms]);
  return { forms, byKey, refresh };
}
