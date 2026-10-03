// Date, date-and-time and time controls (MUI X pickers). Values are stored as ISO text: a date as
// YYYY-MM-DD, a date-time as an ISO instant, a time as HH:mm.
import dayjs, { type Dayjs } from 'dayjs';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import type { WidgetProps } from '@rjsf/utils';

const common = ({ id, label, required, disabled, readonly, rawErrors, options }: WidgetProps) => ({
  label,
  disabled: disabled || readonly,
  readOnly: readonly,
  slotProps: {
    textField: {
      id,
      size: 'small' as const,
      fullWidth: true,
      required,
      error: Boolean(rawErrors?.length),
      helperText: typeof options?.help === 'string' ? options.help : undefined,
      inputProps: undefined
    }
  }
});

const parse = (value: unknown, format?: string): Dayjs | null => {
  if (value === undefined || value === null || value === '') return null;
  const d = format ? dayjs(String(value), format) : dayjs(String(value));
  return d.isValid() ? d : null;
};

export function DateWidget(props: WidgetProps) {
  return <DatePicker {...common(props)} value={parse(props.value)} onChange={(d) => props.onChange(d && d.isValid() ? d.format('YYYY-MM-DD') : undefined)} />;
}

export function DateTimeWidget(props: WidgetProps) {
  return <DateTimePicker {...common(props)} value={parse(props.value)} ampm={false} onChange={(d) => props.onChange(d && d.isValid() ? d.toISOString() : undefined)} />;
}

export function TimeWidget(props: WidgetProps) {
  return <TimePicker {...common(props)} value={parse(props.value, 'HH:mm')} ampm={false} onChange={(d) => props.onChange(d && d.isValid() ? d.format('HH:mm') : undefined)} />;
}
