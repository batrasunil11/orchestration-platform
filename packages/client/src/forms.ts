// Published forms: the list a renderer picks from, one by key, publishing from the designer.
import { type Transport } from './http';
import type { FormDefinition, ModelVersion, StoredForm } from './types';

export function formsApi(t: Transport) {
  return {
    list: () => t.get<StoredForm[]>('/api/forms'),

    /** The latest published version of a form, or null when the key is unknown */
    get: (key: string) => t.optional<StoredForm>(`/api/forms/${encodeURIComponent(key)}`),

    /** Publishes the definition as the next version of its key; screens pick it up on their next load. */
    publish: (definition: FormDefinition) => t.post<ModelVersion>('/api/forms', definition)
  };
}

export type FormsApi = ReturnType<typeof formsApi>;
