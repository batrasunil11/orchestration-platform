// The forms the platform's screens use: published forms from the engine, with the bundled demo forms as
// the fallback for keys that were never published (see the forms library for the cache).
import { loadForms as load, useForms as use } from '@orchestration/forms';
import { client } from '../client';
import { ALL_FORMS } from '../usecases/catalog';

const FALLBACK = { fallback: ALL_FORMS };

export const loadForms = (force = false) => load(client, { force, fallback: ALL_FORMS });

export const useForms = () => use(FALLBACK);

export { mergeForms } from '@orchestration/forms';
