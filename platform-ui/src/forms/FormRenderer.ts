// The contract every form renderer implements. Forms are JSON Schema (see usecases/*/forms); the
// renderer decides how they look. The platform ships a react-jsonschema-form + MUI renderer; an
// organisation can replace it (for example with a Formik-based design-system form library) by
// implementing these props and pointing forms/index.ts at the new component.
import type { FormDefinition } from '../usecases/catalog';
import type { DesignerHooks } from './formContext';

export interface FormRendererProps {
  form: FormDefinition;
  /** Process variables; those listed in form.context are shown read-only above the fields */
  context?: Record<string, unknown>;
  submitLabel: string;
  busy?: boolean;
  /** Called with the values keyed by the schema's property names; they become process variables */
  onSubmit: (values: Record<string, unknown>) => void;
  /** Called as the values change (the builder's sample panel and tests use it) */
  onChange?: (values: Record<string, unknown>) => void;
  /** Builder only: wraps every row, block and cell with design chrome; nothing is editable then */
  designer?: DesignerHooks;
  /** Which tab is open in each tabs block, when the caller wants to keep it across re-mounts */
  openTabs?: Record<string, number>;
  onOpenTab?: (pathKey: string, index: number) => void;
}
