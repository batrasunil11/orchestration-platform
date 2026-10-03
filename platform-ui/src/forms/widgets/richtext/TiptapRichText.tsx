// Rich text with mui-tiptap (MIT): a Tiptap editor styled like the other MUI controls
import { useEffect, useRef } from 'react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import {
  LinkBubbleMenu,
  LinkBubbleMenuHandler,
  MenuButtonBlockquote,
  MenuButtonBold,
  MenuButtonBulletedList,
  MenuButtonCode,
  MenuButtonEditLink,
  MenuButtonItalic,
  MenuButtonOrderedList,
  MenuButtonRedo,
  MenuButtonStrikethrough,
  MenuButtonUnderline,
  MenuButtonUndo,
  MenuControlsContainer,
  MenuDivider,
  MenuSelectHeading,
  RichTextEditor,
  type RichTextEditorRef
} from 'mui-tiptap';
import type { RichTextEditorProps } from './RichTextEditorProps';
import { isEmptyHtml } from './RichTextEditorProps';

export default function TiptapRichText({ id, value, onChange, readOnly, disabled, placeholder, minRows = 4 }: RichTextEditorProps) {
  const ref = useRef<RichTextEditorRef>(null);
  const locked = Boolean(readOnly || disabled);

  // Outside changes (a case variable arriving, a reset) reach the editor; own edits do not loop back
  useEffect(() => {
    const editor = ref.current?.editor;
    if (!editor || editor.isDestroyed) return;
    try {
      const current = editor.getHTML();
      if ((value ?? '') !== current && !(isEmptyHtml(value) && isEmptyHtml(current))) editor.commands.setContent(value ?? '', { emitUpdate: false });
    } catch {
      // the editor is still being set up (its schema is not ready); the content prop covers this render
    }
  }, [value]);

  useEffect(() => {
    const editor = ref.current?.editor;
    if (editor && !editor.isDestroyed) editor.setEditable(!locked);
  }, [locked]);

  return (
    <RichTextEditor
      ref={ref}
      content={value ?? ''}
      editable={!locked}
      extensions={[StarterKit.configure({ link: false, underline: false }), Underline, Link.configure({ openOnClick: false, autolink: true }), LinkBubbleMenuHandler, TextAlign.configure({ types: ['heading', 'paragraph'] }), Placeholder.configure({ placeholder: placeholder ?? '' })]}
      onUpdate={({ editor }) => {
        const html = editor.getHTML();
        onChange(isEmptyHtml(html) ? undefined : html);
      }}
      editorProps={{ attributes: { id: id ?? '', 'data-testid': 'rich-text', style: `min-height: ${minRows * 1.6}em` } }}
      renderControls={() =>
        locked ? null : (
          <MenuControlsContainer>
            <MenuSelectHeading />
            <MenuDivider />
            <MenuButtonBold />
            <MenuButtonItalic />
            <MenuButtonUnderline />
            <MenuButtonStrikethrough />
            <MenuButtonCode />
            <MenuDivider />
            <MenuButtonBulletedList />
            <MenuButtonOrderedList />
            <MenuButtonBlockquote />
            <MenuDivider />
            <MenuButtonEditLink />
            <MenuDivider />
            <MenuButtonUndo />
            <MenuButtonRedo />
          </MenuControlsContainer>
        )
      }
      RichTextFieldProps={{ variant: 'outlined', disabled: locked }}
    >
      {() => <LinkBubbleMenu />}
    </RichTextEditor>
  );
}
