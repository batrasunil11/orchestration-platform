// Forms stored in the platform (published versions in the registry)
import type { FormDefinition } from '../usecases/catalog';
import { ApiError, type ModelVersion } from './models';

export interface StoredForm extends FormDefinition {
  version: number;
}

export async function listForms(): Promise<StoredForm[]> {
  const res = await fetch('/api/forms');
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText}`);
  return res.json();
}

/** Publishes the definition as the next version of its key; screens pick it up on their next load. */
export async function publishForm(definition: FormDefinition): Promise<ModelVersion> {
  const res = await fetch('/api/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(definition) });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).message ?? message;
    } catch {
      // keep status text
    }
    throw new ApiError(message);
  }
  return res.json();
}
