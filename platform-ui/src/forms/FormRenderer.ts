// The contract every form renderer implements. Forms are JSON Schema (see usecases/*/forms); the
// renderer decides how they look. The platform ships a react-jsonschema-form + MUI renderer; an
// organisation can replace it (for example with a Formik-based design-system form library) by
// implementing these props and pointing forms/index.ts at the new component.
import type { FormDefinition } from '../usecases/catalog';

export interface FormRendererProps {
  form: FormDefinition;
  /** Process variables; those listed in form.context are shown read-only above the fields */
  context?: Record<string, unknown>;
  submitLabel: string;
  busy?: boolean;
  /** Called with the values keyed by the schema's property names; they become process variables */
  onSubmit: (values: Record<string, unknown>) => void;
}
