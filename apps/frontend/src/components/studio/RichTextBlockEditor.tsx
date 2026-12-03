import { type FormEvent, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import {
  Bold,
  Check,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline as UnderlineIcon,
  Unlink,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { TiptapJSONDoc } from "@/lib/lessons";

interface RichTextBlockEditorProps {
  value: TiptapJSONDoc;
  editable: boolean;
  placeholder?: string;
  onChange: (next: TiptapJSONDoc) => void;
}

export function RichTextBlockEditor({
  value,
  editable,
  placeholder = "Write instructional explanation, prompts, or examples...",
  onChange,
}: RichTextBlockEditorProps) {
  const lastEmittedRef = useRef<string>(JSON.stringify(value));
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        codeBlock: false,
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        protocols: ["https", "http", "mailto"],
        HTMLAttributes: {
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: value,
    editable,
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as TiptapJSONDoc;
      const serialized = JSON.stringify(json);
      if (serialized !== lastEmittedRef.current) {
        lastEmittedRef.current = serialized;
        onChangeRef.current(json);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) return;
    const incoming = JSON.stringify(value);
    if (incoming !== lastEmittedRef.current) {
      lastEmittedRef.current = incoming;
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return (
      <div className="min-h-24 rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground">
        Loading editor...
      </div>
    );
  }

  const handleToggleLinkBar = () => {
    if (linkOpen) {
      setLinkOpen(false);
      return;
    }
    const previousUrl = (editor.getAttributes("link").href as string | undefined) ?? "";
    setLinkUrl(previousUrl);
    setLinkOpen(true);
  };

  const handleApplyLink = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (trimmed === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) {
      toast.error("Invalid link URL", {
        description: "Only https://, http://, and mailto: links are allowed.",
      });
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: trimmed, target: "_blank", rel: "noopener noreferrer nofollow" })
      .run();
    setLinkOpen(false);
  };

  const handleUnsetLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkUrl("");
    setLinkOpen(false);
  };

  const toolbarBtnClass = (active: boolean) =>
    `inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border text-xs transition-colors ${
      active
        ? "border-primary/50 bg-primary/20 text-foreground"
        : "border-transparent text-muted-foreground hover:border-foreground/25 hover:bg-secondary hover:text-foreground"
    }`;

  return (
    <div className="rounded-xl border border-border bg-background">
      {editable && (
        <div
          role="toolbar"
          aria-label="Rich text formatting"
          className="flex flex-wrap items-center gap-1 border-b border-border px-2.5 py-1.5"
        >
          <button
            type="button"
            title="Heading 2"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={toolbarBtnClass(editor.isActive("heading", { level: 2 }))}
          >
            <Heading2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Heading 3"
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={toolbarBtnClass(editor.isActive("heading", { level: 3 }))}
          >
            <Heading3 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="mx-1 h-4 w-px bg-foreground/12" aria-hidden="true" />
          <button
            type="button"
            title="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={toolbarBtnClass(editor.isActive("bold"))}
          >
            <Bold className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={toolbarBtnClass(editor.isActive("italic"))}
          >
            <Italic className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Underline"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={toolbarBtnClass(editor.isActive("underline"))}
          >
            <UnderlineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={toolbarBtnClass(editor.isActive("strike"))}
          >
            <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Inline code"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={toolbarBtnClass(editor.isActive("code"))}
          >
            <Code className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="mx-1 h-4 w-px bg-foreground/12" aria-hidden="true" />
          <button
            type="button"
            title="Bullet list"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={toolbarBtnClass(editor.isActive("bulletList"))}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Numbered list"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={toolbarBtnClass(editor.isActive("orderedList"))}
          >
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Blockquote"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={toolbarBtnClass(editor.isActive("blockquote"))}
          >
            <Quote className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Insert or edit link"
            onClick={handleToggleLinkBar}
            className={toolbarBtnClass(editor.isActive("link") || linkOpen)}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {editable && linkOpen && (
        <form
          onSubmit={handleApplyLink}
          className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/90 px-2.5 py-2"
        >
          <input
            type="text"
            aria-label="Link URL"
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.org"
            className="min-h-7 flex-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
          />
          <button
            type="submit"
            title="Apply link"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            Apply
          </button>
          {editor.isActive("link") && (
            <button
              type="button"
              title="Remove link"
              onClick={handleUnsetLink}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-destructive/35 bg-destructive/14 px-2 text-[11px] text-destructive hover:bg-destructive/24"
            >
              <Unlink className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            title="Cancel"
            onClick={() => setLinkOpen(false)}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </form>
      )}

      <div className="tutorgrid-prose px-3.5 py-3">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
