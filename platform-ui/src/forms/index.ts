// Single place that chooses the form renderer. Swap the import to use a different implementation
// (it must implement FormRendererProps); every screen that shows a form imports TaskForm from here.
export { SchemaForm as TaskForm } from './SchemaForm';
export type { FormRendererProps } from './FormRenderer';
