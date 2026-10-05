// The contract a rich text editor implements. The platform ships two: mui-tiptap (default, MIT) and
// CKEditor 5 (GPL or commercial licence key). The form stores HTML either way, so swapping the editor
// changes nothing in the definitions or the stored case data.
export interface RichTextEditorProps {
  id?: string;
  /** HTML */
  value: string;
  onChange: (html: string | undefined) => void;
  readOnly?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Rough height in text lines */
  minRows?: number;
}

/** "<p></p>" and friends count as empty */
export const isEmptyHtml = (html: string | undefined) => !html || html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '').trim() === '';
