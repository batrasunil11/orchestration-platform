// The controls a form definition can name, mapped to React components. A definition says
// `"ui:widget": "amount"` or `"ui:field": "grid"`; this file says what renders it. To use a different
// component for a control (a rich text editor of your own, a data grid), implement it against the same
// props and register it under the same name here; nothing in the builder, the definitions or the
// screens changes.
import type { RegistryFieldsType, RegistryWidgetsType } from '@rjsf/utils';
import { AutocompleteField } from './AutocompleteField';
import { ChoiceField } from './ChoiceField';
import { CalculatedWidget } from './CalculatedWidget';
import { SwitchWidget, ToggleButtonsWidget } from './choices';
import { DateTimeWidget, DateWidget, TimeWidget } from './dates';
import { GridField, RepeatingField } from './GridField';
import { AmountWidget, PercentWidget } from './numbers';
import { RichTextWidget } from './richtext/index';
import { DataGridField } from './DataGridField';
import { TreeField } from './TreeField';
import { DecisionButtonsWidget } from './DecisionButtonsWidget';
import { FileUploadField } from './FileUploadField';
import { AppComponentField } from './AppComponentField';

export const PLATFORM_WIDGETS: RegistryWidgetsType = {
  richText: RichTextWidget,
  amount: AmountWidget,
  percent: PercentWidget,
  DateWidget,
  date: DateWidget,
  DateTimeWidget,
  dateTime: DateTimeWidget,
  time: TimeWidget,
  toggleButtons: ToggleButtonsWidget,
  switch: SwitchWidget,
  calculated: CalculatedWidget,
  decisionButtons: DecisionButtonsWidget
};

export const PLATFORM_FIELDS: RegistryFieldsType = {
  grid: GridField,
  repeating: RepeatingField,
  autocomplete: AutocompleteField,
  choice: ChoiceField,
  dataGrid: DataGridField,
  tree: TreeField,
  fileUpload: FileUploadField,
  appComponent: AppComponentField
};
