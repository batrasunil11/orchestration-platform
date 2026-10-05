# @orchestration/forms

The platform's forms in any React application: a task's form by task id, a process's start form by
process key, or any published form by key, with every control, rule, calculation and data source the
designer offers, and events for the host application. The platform itself renders its forms with this
package.

```tsx
import { createClient } from '@orchestration/client';
import { PlatformProvider, TaskForm, StartForm, FormView } from '@orchestration/forms';
import '@orchestration/forms/style.css';

const client = createClient({ baseUrl: 'https://engine.example.com', project: 'demo', user: 'credit-analyst' });

<ThemeProvider theme={yourTheme}>                                  {/* the app owns the MUI theme */}
  <PlatformProvider client={client} components={{ ClientSummaryCard, PdfViewer }} onEvent={log}>
    <TaskForm taskId={id} onCompleted={() => navigate('/inbox')} />
    <StartForm processKey="creditAssessment" onStarted={({ processInstanceId }) => navigate(`/cases/${processInstanceId}`)} />
    <FormView formKey="ca-review" caseData={variables} readOnly />
  </PlatformProvider>
</ThemeProvider>
```

## Components

| Component                 | Shows                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `<TaskForm taskId>`       | the task's form with its case data; header with queue, due date and who has it; Pick up / Put back; completes the task. `onCompleted`, `onError`, `showHeader`, `claim`, `headerActions`. |
| `<StartForm processKey>`  | the process's start form; starts the case as the client's user. `onStarted`, `values` to prefill, `fallbackForm`. |
| `<FormView form \| formKey>` | one form, by definition or key: `caseData`, `readOnly`, `onSubmit` (absent = read-only), `onChange`. |

Hooks for applications that build their own screens: `useForms()`, `useForm(key)`, `useTask(taskId)`,
`useStartForms()`.

## Events

Every form raises one shape of event, to its own `onEvent` and to the provider's:

```ts
{ type: 'change' | 'submit' | 'completed' | 'started' | 'error' | 'action' | 'component',
  formKey, taskId?, processInstanceId?, values, field?, name?, payload? }
```

- `action` comes from an action button of kind **Tell the application** ("open the client file", "print"):
  `name` is what the designer typed, `values` the form's values. The form does nothing else; the
  application decides.
- `component` comes from an app component calling `emit(payload)`.
- `completed` / `started` tell you a task was completed or a case started, with the ids.

## App components

A form can place a component of the application: a chart, a document viewer, a client header. The designer
only knows its **name** and settings (the **App component** control); the application provides it:

```tsx
const PdfViewer: AppComponent = ({ value, onChange, values, caseData, props, readOnly, emit }) => …;
<PlatformProvider components={{ PdfViewer }}>
```

`values` are the form's current values plus the case data, `props` the settings typed in the designer
(name = value lines), `value`/`onChange` the field's own value when the control **holds a value** (what the
component sets is saved like any other field), `emit` raises a `component` event. A name nothing is
registered under shows a placeholder saying so, so forms stay usable in the platform.

## Replacing the renderer

`SchemaForm` implements `FormRendererProps` with react-jsonschema-form and MUI. A different renderer (a
design-system form library) implements the same props; the designer, the definitions and the screens do
not change.

## Building

`npm run build` writes `dist/index.js`, `dist/forms.css` and the declarations. React, MUI and Emotion are
peer dependencies; the application provides them and its `ThemeProvider`.
