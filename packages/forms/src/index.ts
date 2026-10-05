// @orchestration/forms: the platform's forms in any React application.
//
//   <PlatformProvider client={client} components={{ ClientSummaryCard }} onEvent={log}>
//     <TaskForm taskId={id} onCompleted={() => navigate('/inbox')} />
//     <StartForm processKey="creditAssessment" onStarted={({ processInstanceId }) => …} />
//     <FormView formKey="ca-review" caseData={variables} readOnly />
//   </PlatformProvider>
//
// The host owns the MUI ThemeProvider; this library never creates one. Import the stylesheet once:
// import '@orchestration/forms/style.css'.
export { PlatformProvider, usePlatform, useClient, type AppComponent, type AppComponentProps, type PlatformProviderProps } from './provider';
export { FormView, type FormViewProps } from './FormView';
export { TaskForm, isOverdue, type TaskFormProps } from './TaskForm';
export { StartForm, genericStartForm, type StartFormProps } from './StartForm';
export { useForms, useForm, useTask, useStartForms, loadForms, mergeForms, type TaskState } from './hooks';
export type { FormEvent, FormEventHandler, FormEventType } from './events';

// The renderer itself and the pieces a designer or a replacement renderer builds on
export { SchemaForm } from './SchemaForm';
export type { FormRendererProps, RawEmit } from './FormRenderer';
export type { DesignerHooks, PlatformFormContext } from './formContext';
export { pathKey } from './formContext';
export * from './layout';
export * from './rules';
export { effectiveForm, scopeOf, withoutHidden, rulesOf, type EffectiveForm } from './effectiveForm';
export { applyCalculations, calculationsOf, type Calculation } from './calculations';
export { ValueView, DisplayValue, CaseDetails, Callout, TextBlock, FormDivider, Markdown, formatValue, substitute, labelOf } from './display';
export { ACTION_ICONS, actionIcon, fillUrl, describe as describeAction, LinkBlock, ActionButton } from './actions';
export { PLATFORM_FIELDS, PLATFORM_WIDGETS } from './widgets/index';
export { useOptions, useLookupInfos, optionsFromSchema, optionsFromVariable, paramValues, pathValue, fromEntry, type Option, type SourceOptions } from './widgets/options';
export { columnsOf as gridColumnsOf, type Column } from './widgets/GridField';
export { parseNumber } from './widgets/numbers';
export { isEmptyHtml } from './widgets/richtext/RichTextEditorProps';
