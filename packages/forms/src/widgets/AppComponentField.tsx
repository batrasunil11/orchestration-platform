// A place in the form for a component of the host application: a chart, a document viewer, a client
// header, anything the application registers under a name with PlatformProvider. The designer only knows
// the name and the settings; when nothing is registered under the name a placeholder says so.
import { useCallback } from 'react';
import type { FieldProps } from '@rjsf/utils';
import { Box, Typography } from '@mui/material';
import WidgetsOutlinedIcon from '@mui/icons-material/WidgetsOutlined';
import type { PlatformFormContext } from '../formContext';
import type { AppComponent } from '../provider';

interface Options {
  component?: string;
  props?: Record<string, unknown>;
  /** The component edits this field's value (otherwise it only shows things) */
  holdsValue?: boolean;
  height?: number;
}

export function AppComponentField({ schema, uiSchema, formData, onChange, disabled, readonly, fieldPathId, registry }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as Options;
  const name = options.component ?? '';
  const field = fieldPathId.path[fieldPathId.path.length - 1]?.toString() ?? fieldPathId.$id.replace(/^root_/, '');
  const Component = (ctx?.components as Record<string, AppComponent> | undefined)?.[name];
  const locked = Boolean(disabled || readonly || ctx?.designer);
  const title = typeof schema.title === 'string' ? schema.title : undefined;

  const change = useCallback(
    (value: unknown) => {
      if (!locked && options.holdsValue) onChange(value, fieldPathId.path);
    },
    [locked, options.holdsValue, onChange, fieldPathId.path]
  );
  const emit = useCallback((payload: unknown) => ctx?.emit?.('component', name, payload), [ctx, name]);

  if (!Component) {
    return (
      <Box
        data-testid={`app-component-${name || 'unnamed'}`}
        sx={{ border: '1px dashed', borderColor: 'divider', borderRadius: 1, p: 2, minHeight: options.height ?? 72, display: 'flex', alignItems: 'center', gap: 1.5, color: 'text.secondary', bgcolor: 'action.hover' }}
      >
        <WidgetsOutlinedIcon fontSize="small" />
        <Box>
          <Typography variant="body2">{title ?? 'App component'}</Typography>
          <Typography variant="caption">{name ? `“${name}” is provided by the application that embeds this form.` : 'No component name yet: choose one in the settings.'}</Typography>
        </Box>
      </Box>
    );
  }
  return (
    <Box data-testid={`app-component-${name}`} sx={{ minHeight: options.height }}>
      {title && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
          {title}
        </Typography>
      )}
      {/* a component that holds no value cannot change anything: it gets readOnly so it shows no inert controls */}
      <Component value={formData} onChange={change} values={ctx?.scope ?? {}} caseData={ctx?.caseData ?? {}} field={field} props={options.props ?? {}} readOnly={locked || !options.holdsValue} emit={emit} />
    </Box>
  );
}
