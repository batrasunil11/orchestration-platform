// Rich text with CKEditor 5. CKEditor 5 is GPL-licensed or commercial: the licence key comes from
// VITE_CKEDITOR_LICENSE_KEY ("GPL" when unset, which is right only for GPL-compatible deployments).
// Selected with VITE_RICH_TEXT_EDITOR=ckeditor; see index.tsx.
import { useEffect, useRef } from 'react';
import { CKEditor } from '@ckeditor/ckeditor5-react';
import { Autoformat, BlockQuote, Bold, ClassicEditor, Essentials, Heading, Italic, Link, List, Paragraph, Strikethrough, Table, TableToolbar, Underline, type EditorConfig } from 'ckeditor5';
import 'ckeditor5/ckeditor5.css';
import { Box } from '@mui/material';
import type { RichTextEditorProps } from './RichTextEditorProps';
import { isEmptyHtml } from './RichTextEditorProps';

const LICENSE_KEY = (import.meta.env.VITE_CKEDITOR_LICENSE_KEY as string | undefined) || 'GPL';

const CONFIG: EditorConfig = {
  licenseKey: LICENSE_KEY,
  plugins: [Essentials, Autoformat, Paragraph, Heading, Bold, Italic, Underline, Strikethrough, Link, List, BlockQuote, Table, TableToolbar],
  toolbar: ['heading', '|', 'bold', 'italic', 'underline', 'strikethrough', '|', 'link', 'bulletedList', 'numberedList', 'blockQuote', 'insertTable', '|', 'undo', 'redo'],
  table: { contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'] }
};

export default function CKEditorRichText({ id, value, onChange, readOnly, disabled, placeholder, minRows = 4 }: RichTextEditorProps) {
  const editorRef = useRef<ClassicEditor | null>(null);
  const locked = Boolean(readOnly || disabled);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (locked) editor.enableReadOnlyMode('form');
    else editor.disableReadOnlyMode('form');
  }, [locked]);

  return (
    <Box id={id} data-testid="rich-text" sx={{ '& .ck-editor__editable': { minHeight: `${minRows * 1.6}em` }, '& .ck.ck-editor__main > .ck-editor__editable': { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 } }}>
      <CKEditor
        editor={ClassicEditor}
        config={{ ...CONFIG, placeholder }}
        data={value ?? ''}
        disabled={locked}
        onReady={(editor) => {
          editorRef.current = editor;
        }}
        onChange={(_, editor) => {
          const html = editor.getData();
          onChange(isEmptyHtml(html) ? undefined : html);
        }}
      />
    </Box>
  );
}
