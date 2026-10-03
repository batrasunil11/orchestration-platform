// Which rich text editor the forms use. The default is mui-tiptap (bundled); VITE_RICH_TEXT_EDITOR=ckeditor
// switches to CKEditor 5, loaded on demand (and started loading at once so the first form does not wait).
import { lazy, Suspense, type ComponentType } from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import type { WidgetProps } from '@rjsf/utils';
import type { RichTextEditorProps } from './RichTextEditorProps';
import TiptapRichText from './TiptapRichText';

const EDITOR = (import.meta.env.VITE_RICH_TEXT_EDITOR as string | undefined)?.toLowerCase() === 'ckeditor' ? 'ckeditor' : 'tiptap';

const loadCKEditor = EDITOR === 'ckeditor' ? import('./CKEditorRichText') : null;
const Editor: ComponentType<RichTextEditorProps> = loadCKEditor ? lazy(() => loadCKEditor) : TiptapRichText;

export const RICH_TEXT_EDITOR_NAME = EDITOR === 'ckeditor' ? 'CKEditor 5' : 'Tiptap';

/** The form control: label, required marker, errors around the chosen editor */
export function RichTextWidget({ id, label, value, required, disabled, readonly, onChange, rawErrors, placeholder, options }: WidgetProps) {
  const rows = typeof options?.rows === 'number' ? options.rows : 4;
  return (
    <Box data-testid={`richtext-${id}`}>
      {label && (
        <Typography variant="body2" color={rawErrors?.length ? 'error' : 'text.secondary'} sx={{ mb: 0.5 }}>
          {label}
          {required && ' *'}
        </Typography>
      )}
      <Suspense fallback={<Skeleton variant="rounded" height={rows * 26 + 44} />}>
        <Editor id={id} value={typeof value === 'string' ? value : ''} onChange={onChange} readOnly={readonly} disabled={disabled} placeholder={placeholder} minRows={rows} />
      </Suspense>
      {rawErrors?.length ? (
        <Typography variant="caption" color="error">
          {rawErrors[0]}
        </Typography>
      ) : null}
    </Box>
  );
}
