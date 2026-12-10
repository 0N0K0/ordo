import { LabeledField } from '../../../components/inputs/LabeledField';

import { Input } from '@mantine/core';
import { getUploadImageExtension, Link, RichTextEditor } from '@mantine/tiptap';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';
import { uploadAttachment } from '../../../components/markdown/attachments';
import { notifyFailure } from '../../../components/feedback/notify';

interface RichEditorProps {
  /** HTML content. */
  value: string;
  onChange: (html: string) => void;
  label?: string;
  /** Minimum height of the editing area, in px. */
  minHeight?: number;
  /** Shows the "HTML code" control (signatures). */
  sourceCode?: boolean;
  autoFocus?: boolean;
  /** Error under the editor. Optional. */
  error?: string;
  /** The editor (its text, its HTML code, its toolbar) loses the focus (a value saved then). Optional. */
  onBlur?: () => void;
}

/**
 * Uploads an image picked, dropped or pasted in the editor.
 * @param {File} file Image.
 * @returns {Promise<string>} URL of the stored image.
 */
const uploadImage = async (file: File) => (await uploadAttachment(file)).url;

/**
 * Tells why an image was not uploaded.
 * @param {File} _file Image.
 * @param {unknown} error Error.
 * @returns {void}
 */
const imageUploadError = (_file: File, error: unknown) => notifyFailure(error, 'Image non envoyée.');

// Images uploaded (button, drop, paste: the plain image extension lets the button do nothing), resized by
// their corners keeping their proportions (logos of signatures).
const UploadImage = getUploadImageExtension(Image, { onImageUpload: uploadImage, onImageUploadError: imageUploadError });

/**
 * Rich text editor producing HTML (mails, signatures): formatting, lists, links, alignment, images
 * (uploaded from the button, a drop or a paste, resizable, then embedded in the sent mail) and, optionally, editing of the raw HTML.
 * @param {RichEditorProps} props Component props.
 * @returns {JSX.Element} Editor.
 */
export function RichEditor({ value, onChange, label, minHeight = 200, sourceCode, autoFocus, error, onBlur }: RichEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({ openOnClick: false }),
      UploadImage.configure({
        inline: true,
        resize: { enabled: true, directions: ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'], minWidth: 24, minHeight: 24, alwaysPreserveAspectRatio: true },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: value,
    autofocus: autoFocus ? 'start' : false,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  // Content replaced from outside (another signature, a reply…).
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  const field = (
    <RichTextEditor
      editor={editor}
      onImageUpload={uploadImage}
      onImageUploadError={imageUploadError}
      // Left once the focus goes out of the whole editor, not from its text to its toolbar.
      onBlur={(event) => onBlur && !event.currentTarget.contains(event.relatedTarget) && onBlur()}
    >
      <RichTextEditor.Toolbar sticky stickyOffset={0}>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Bold />
          <RichTextEditor.Italic />
          <RichTextEditor.Underline />
          <RichTextEditor.Strikethrough />
          <RichTextEditor.ClearFormatting />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.H2 />
          <RichTextEditor.H3 />
          <RichTextEditor.Blockquote />
          <RichTextEditor.BulletList />
          <RichTextEditor.OrderedList />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Link />
          <RichTextEditor.Unlink />
          <RichTextEditor.ImageUpload />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.AlignLeft />
          <RichTextEditor.AlignCenter />
          <RichTextEditor.AlignRight />
        </RichTextEditor.ControlsGroup>
        <RichTextEditor.ControlsGroup>
          <RichTextEditor.Undo />
          <RichTextEditor.Redo />
          {sourceCode && <RichTextEditor.SourceCode />}
        </RichTextEditor.ControlsGroup>
      </RichTextEditor.Toolbar>
      <RichTextEditor.Content style={{ minHeight }} />
    </RichTextEditor>
  );
  if (label)
    return (
      <LabeledField label={label} error={error}>
        {field}
      </LabeledField>
    );
  return (
    <>
      {field}
      {error && <Input.Error>{error}</Input.Error>}
    </>
  );
}
