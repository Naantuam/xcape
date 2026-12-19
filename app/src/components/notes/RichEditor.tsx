import { useEffect, useRef, useState } from 'react'
import { EditorContent, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import CodeBlock from '@tiptap/extension-code-block'
import { Placeholder } from '@tiptap/extensions'
import { baseExtensions, looksLikeMarkdown, stripAutolinks, tidyMarkdown } from '../../lib/editorExtensions.ts'
import { CodeBlockView } from './CodeBlockView.tsx'

// The main writing surface: you type into the formatted page (like a normal
// word processor). The note is still plain Markdown on disk — loaded with
// @tiptap/markdown and saved back as Markdown on every edit.
const CodeBlockWithDiagrams = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
})

const DIAGRAM_TEMPLATE = 'flowchart LR\n  A[Start] --> B[Next step]\n  B --> C[Done]'

export function RichEditor({
  value,
  onChange,
  onSelectionChange,
}: {
  value: string
  onChange: (v: string) => void
  /** Current selection as plain text (trimmed), for select-to-tag. '' when nothing is selected. */
  onSelectionChange?: (text: string) => void
}) {
  // Last Markdown we emitted or loaded — lets us tell our own edits apart from
  // outside changes (switching note, "Insert into note" from the AI).
  const known = useRef<string | null>(null)
  const cb = useRef({ onChange, onSelectionChange })
  useEffect(() => {
    cb.current = { onChange, onSelectionChange }
  })

  const editorRef = useRef<Editor | null>(null)
  const editor = useEditor({
    extensions: [
      ...baseExtensions({ codeBlock: CodeBlockWithDiagrams }),
      Placeholder.configure({ placeholder: 'Start writing… (paste Markdown and it formats itself)' }),
    ],
    content: '',
    editorProps: {
      attributes: { class: 'md-preview rich-editor', spellcheck: 'true' },
      // Plain-text paste that looks like Markdown (e.g. "**bold**") is converted.
      // Rich pastes (from a browser or the chat) keep their formatting as usual.
      handlePaste: (_view, event) => {
        const data = event.clipboardData
        if (!data || data.types.includes('text/html')) return false
        const text = data.getData('text/plain')
        const ed = editorRef.current
        if (!ed?.markdown || !text || !looksLikeMarkdown(text)) return false
        ed.commands.insertContent(stripAutolinks(ed.markdown.parse(text)))
        return true
      },
    },
    onUpdate: ({ editor }) => {
      const md = tidyMarkdown(editor.getMarkdown())
      known.current = md
      cb.current.onChange(md)
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to, empty } = editor.state.selection
      cb.current.onSelectionChange?.(empty ? '' : editor.state.doc.textBetween(from, to, ' ').trim())
    },
  })
  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  // Load outside changes without echoing them back as an edit (so opening a
  // note never rewrites the file).
  useEffect(() => {
    if (!editor?.markdown || value === known.current) return
    editor.commands.setContent(stripAutolinks(editor.markdown.parse(value)), { emitUpdate: false })
    known.current = value
  }, [value, editor])

  if (!editor) return null
  return (
    <div className="flex h-full flex-col">
      <Toolbar editor={editor} />
      <div className="min-h-0 flex-1 overflow-y-auto bg-void px-6 py-5" onClick={() => editor.chain().focus().run()}>
        <div onClick={(e) => e.stopPropagation()}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      link: e.isActive('link'),
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })
  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')
  const c = () => editor.chain().focus()

  const applyLink = () => {
    const url = href.trim()
    if (!url) c().extendMarkRange('link').unsetLink().run()
    else if (/^(https?:\/\/|mailto:)/i.test(url)) c().extendMarkRange('link').setLink({ href: url }).run()
    else c().extendMarkRange('link').setLink({ href: `https://${url}` }).run()
    setLinkOpen(false)
    setHref('')
  }

  return (
    <div className="shrink-0 border-b border-edge bg-panel px-3 py-1.5">
      <div className="flex items-center gap-0.5 overflow-x-auto">
      <TB on={s.bold} title="Bold (Ctrl+B)" onClick={() => c().toggleBold().run()}>
        <b>B</b>
      </TB>
      <TB on={s.italic} title="Italic (Ctrl+I)" onClick={() => c().toggleItalic().run()}>
        <i className="font-serif">I</i>
      </TB>
      <TB on={s.strike} title="Strikethrough" onClick={() => c().toggleStrike().run()}>
        <s>S</s>
      </TB>
      <TB on={s.code} title="Inline code" onClick={() => c().toggleCode().run()}>
        <span className="font-mono text-[11px]">{'</>'}</span>
      </TB>
      <TB on={s.link} title="Link" onClick={() => setLinkOpen((v) => !v)}>
        <Icon d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      </TB>
      <Sep />
      <TB on={s.h1} title="Heading 1" onClick={() => c().toggleHeading({ level: 1 }).run()}>
        H1
      </TB>
      <TB on={s.h2} title="Heading 2" onClick={() => c().toggleHeading({ level: 2 }).run()}>
        H2
      </TB>
      <TB on={s.h3} title="Heading 3" onClick={() => c().toggleHeading({ level: 3 }).run()}>
        H3
      </TB>
      <Sep />
      <TB on={s.bullet} title="Bulleted list" onClick={() => c().toggleBulletList().run()}>
        <Icon d="M9 6h11 M9 12h11 M9 18h11 M4.5 6h.01 M4.5 12h.01 M4.5 18h.01" />
      </TB>
      <TB on={s.ordered} title="Numbered list" onClick={() => c().toggleOrderedList().run()}>
        <Icon d="M10 6h10 M10 12h10 M10 18h10 M4 5l1.5-1v5 M3.5 14.5a1.5 1.5 0 0 1 3 .5L3.5 19h3" />
      </TB>
      <TB on={s.task} title="Checklist" onClick={() => c().toggleTaskList().run()}>
        <Icon d="M4 5h5v5H4z M5.5 7.5l1 1 2-2 M12 7.5h8 M4 14h5v5H4z M12 16.5h8" />
      </TB>
      <TB on={s.quote} title="Quote" onClick={() => c().toggleBlockquote().run()}>
        <Icon d="M7 7h4v5H8l-1 4 M14 7h4v5h-3l-1 4" />
      </TB>
      <TB on={s.codeBlock} title="Code block" onClick={() => c().toggleCodeBlock().run()}>
        <Icon d="M8 8l-4 4 4 4 M16 8l4 4-4 4" />
      </TB>
      <Sep />
      <TB
        title="Insert diagram (Mermaid)"
        onClick={() =>
          c()
            .insertContent({ type: 'codeBlock', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: DIAGRAM_TEMPLATE }] })
            .run()
        }
      >
        <Icon d="M3 5h6v4H3z M15 15h6v4h-6z M15 5h6v4h-6z M9 7h6 M18 9v6" />
      </TB>
      <TB
        on={s.table}
        title={s.table ? 'Add a row below' : 'Insert table'}
        onClick={() => (s.table ? c().addRowAfter().run() : c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}
      >
        <Icon d="M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14 M15 5v14" />
        {s.table && <span className="ml-1 text-[11px]">+ Row</span>}
      </TB>
      {s.table && (
        <>
          <TB title="Add a column" onClick={() => c().addColumnAfter().run()}>
            <span className="text-[11px]">+ Col</span>
          </TB>
          <TB title="Delete table" onClick={() => c().deleteTable().run()}>
            <span className="text-[11px] text-danger">Delete table</span>
          </TB>
        </>
      )}
      <TB title="Divider" onClick={() => c().setHorizontalRule().run()}>
        <Icon d="M4 12h16" />
      </TB>
      <span className="ml-auto" />
      <TB title="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => c().undo().run()}>
        <Icon d="M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3" />
      </TB>
      <TB title="Redo (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={() => c().redo().run()}>
        <Icon d="M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3" />
      </TB>
      </div>

      {linkOpen && (
        <div className="mt-1 flex w-full items-center gap-2">
          <input
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyLink()
              if (e.key === 'Escape') setLinkOpen(false)
            }}
            placeholder="https://… (empty removes the link)"
            className="flex-1 rounded-md border border-edge bg-void px-2 py-1 text-xs text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
          />
          <button onClick={applyLink} className="rounded-md border border-brand-edge px-2 py-1 text-xs text-brand">
            Apply
          </button>
        </div>
      )}
    </div>
  )
}

function TB({
  on,
  title,
  onClick,
  disabled,
  children,
}: {
  on?: boolean
  title: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={on}
      disabled={disabled}
      // Keep the editor's selection: don't steal focus on mousedown.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded px-1.5 text-xs transition disabled:opacity-30 ${
        on ? 'bg-brand-dim text-brand' : 'text-moon hover:bg-raised hover:text-suit'
      }`}
    >
      {children}
    </button>
  )
}

function Sep() {
  return <span className="mx-1 h-4 w-px bg-edge" />
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
