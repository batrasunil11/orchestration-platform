// What a form tells the application that embeds it. One shape for everything, so a host can route all
// events through one handler (the provider's onEvent) or listen to a single form's onEvent.

export type FormEventType =
  /** The values changed (every keystroke, after rules and calculations) */
  | 'change'
  /** The person pressed the submit or a decision button and the values passed validation */
  | 'submit'
  /** A task was completed in the engine */
  | 'completed'
  /** A case was started in the engine */
  | 'started'
  /** A call to the engine failed */
  | 'error'
  /** An action button of kind "Tell the application" was pressed */
  | 'action'
  /** An app component raised something of its own */
  | 'component';

export interface FormEvent {
  type: FormEventType;
  formKey: string;
  /** The task the form belongs to, when it is a task form */
  taskId?: string;
  /** The case, when known (task forms always; start forms once started) */
  processInstanceId?: string;
  /** The values at the time of the event */
  values: Record<string, unknown>;
  /** change: the field that changed (when it can be told) */
  field?: string;
  /** action / component: the name the designer gave the button or the component */
  name?: string;
  /** component: whatever the component sent; error: the Error */
  payload?: unknown;
}

export type FormEventHandler = (event: FormEvent) => void;
