// Rich text: the stand-in until the editor of phase 4 lands (see index.ts for the registration)
import { TextField } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';

/** Rich text: stand-in is a plain multi-line box storing the text as typed. */
export function RichTextWidget({ id, label, value, required, disabled, readonly, onChange, rawErrors }: WidgetProps) {
  return (
    <TextField
      id={id}
      label={label}
      required={required}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      disabled={disabled || readonly}
      error={Boolean(rawErrors?.length)}
      multiline
      minRows={4}
      fullWidth
      helperText="Formatted text. The demo shows a plain text box; a rich text editor component registers under the same name."
    />
  );
}
