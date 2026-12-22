// The rich editor's building blocks, in one place so the editor and the
// Markdown round-trip tests use exactly the same schema.
//
// Notes stay plain Markdown on disk: the editor loads Markdown and saves
// Markdown (@tiptap/markdown). Only blocks with a Markdown form are enabled —
// e.g. no underline, because standard Markdown has none.
import type { AnyExtension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import Image from '@tiptap/extension-image'
import { attachmentId, resolveAttachment } from './attachments.ts'

/**
 * Images keep their Markdown (`![alt](src)`) so nothing is lost on save.
 * Shown in the editor only when they're local: an encrypted capture
 * (`xcape-att:`, decrypted on this computer) or an inline data: image. A remote
 * image is never loaded automatically (it could leak that you opened the note,
 * or carry an exfiltration URL) — the CSP blocks it too.
 */
const NoteImage = Image.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('figure')
      dom.className = 'note-image'
      const src = String(node.attrs.src ?? '')
      const alt = String(node.attrs.alt ?? '')
      const id = attachmentId(src)
      const img = document.createElement('img')
      img.alt = alt
      img.draggable = false
      const caption = (text: string) => {
        const c = document.createElement('figcaption')
        c.textContent = text
        dom.appendChild(c)
      }
      if (id) {
        dom.appendChild(img)
        void resolveAttachment(id).then((url) => {
          if (url) img.src = url
          else {
            img.remove()
            caption(`🔒 ${alt || 'Image'} — can't be opened (missing or locked)`)
          }
        })
        if (alt) caption(alt)
      } else if (src.startsWith('data:image/')) {
        img.src = src
        dom.appendChild(img)
      } else {
        caption(`🔒 remote image not loaded — ${alt || 'image'}`)
      }
      return { dom }
    }
  },
})

/** `codeBlock`: the editor passes its own (with the diagram view); tests use the default. */
export function baseExtensions(opts: { codeBlock?: AnyExtension } = {}): AnyExtension[] {
  return [
    ...(opts.codeBlock ? [opts.codeBlock] : []),
    StarterKit.configure({
      underline: false, // not representable in plain Markdown
      ...(opts.codeBlock ? { codeBlock: false as const } : {}),
      link: {
        openOnClick: false, // clicking edits; links open from the rendered/exported doc
        autolink: true,
        protocols: ['http', 'https', 'mailto'],
        defaultProtocol: 'https',
      },
    }),
    NoteImage.configure({ inline: false, allowBase64: false }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Markdown.configure({ indentation: { style: 'space', size: 2 } }),
  ]
}

/**
 * Does plain pasted text look like Markdown worth converting? Conservative on
 * purpose: ordinary prose pastes stay as typed text.
 */
export function looksLikeMarkdown(text: string): boolean {
  return (
    /(\*\*|__)[^\s*_][^\n]*?\1/.test(text) || // **bold**
    /^#{1,6}\s+\S/m.test(text) || // # heading
    /^\s*([-*+]|\d+\.)\s+\S/m.test(text) || // lists
    /^\s*[-*]\s+\[[ xX]\]\s/m.test(text) || // - [ ] tasks
    /^```/m.test(text) || // code fences
    /^>\s+\S/m.test(text) || // quotes
    /\[[^\]]+\]\([^)]+\)/.test(text) || // [link](url)
    /^\|.+\|\s*$/m.test(text) // tables
  )
}

/**
 * Tidy the editor's Markdown output: collapse runs of blank lines the table
 * serializer adds (outside code fences only) and end with one newline.
 */
export function tidyMarkdown(md: string): string {
  const parts = md.split(/(^```[\s\S]*?^```)/m)
  const body = parts.map((p, i) => (i % 2 === 1 ? p : p.replace(/\n{3,}/g, '\n\n'))).join('')
  return body.replace(/\s+$/, '') + '\n'
}

type JSONNode = { type?: string; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: JSONNode[] }

/**
 * The Markdown parser auto-links bare emails/URLs (jane@x.com → a mailto link).
 * That would rewrite what the user typed, so remove link marks whose text IS
 * the address. Links written as [text](url) keep their mark.
 */
export function stripAutolinks<T extends JSONNode>(node: T): T {
  const marks = node.marks?.filter((m) => {
    if (m.type !== 'link' || typeof node.text !== 'string') return true
    const href = String(m.attrs?.href ?? '')
    const t = node.text
    return !(href === t || href === `mailto:${t}` || href === `http://${t}` || href === `https://${t}`)
  })
  return {
    ...node,
    ...(node.marks ? { marks } : {}),
    ...(node.content ? { content: node.content.map(stripAutolinks) } : {}),
  }
}
