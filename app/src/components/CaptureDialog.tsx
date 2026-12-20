import { useMemo, useState } from 'react'
import { suggestDestinations, INBOX } from '../lib/capture.ts'
import type { NoteText } from '../lib/capture.ts'

/**
 * Quick capture (req #2, #3): type or paste a thought, or paste/drop a
 * screenshot (its text is read on this computer — the image never leaves).
 * Xcape suggests which note it belongs in, locally; one click files it.
 */
export function CaptureDialog({
  notes,
  activePath,
  onSave,
  onCancel,
  readImage,
}: {
  notes: NoteText[]
  activePath: string | null
  onSave: (dest: string, text: string) => void
  onCancel: () => void
  /** Local OCR: image → text. Undefined while unavailable. */
  readImage?: (img: Blob) => Promise<string>
}) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [reading, setReading] = useState('')
  const suggestions = useMemo(() => suggestDestinations(text, notes), [text, notes])
  // Best match is preselected until the user picks something else.
  const dest = picked ?? suggestions[0] ?? INBOX
  const options = [...new Set([...suggestions, ...(activePath ? [activePath] : []), INBOX, ...notes.map((n) => n.path)])]

  async function addImage(img: Blob) {
    if (!readImage) return
    setReading('Reading the image on this computer…')
    try {
      const found = (await readImage(img)).trim()
      setText((t) => (t.trim() ? `${t.trim()}\n\n${found}` : found))
      setReading(found ? '' : 'No text found in that image.')
    } catch (e) {
      setReading(`Couldn't read the image: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const img = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))?.getAsFile()
    if (img) {
      e.preventDefault()
      void addImage(img)
    }
  }

  const label = (p: string) => (p === INBOX ? 'Inbox' : p.replace(/\.md$/, ''))

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-sm" onClick={onCancel}>
      <div className="w-full max-w-lg rounded-xl border border-edge-strong bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-4">
          <h2 className="text-sm font-semibold text-suit">Capture</h2>
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={onPaste}
            onDrop={(e) => {
              const img = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
              if (img) {
                e.preventDefault()
                void addImage(img)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) onSave(dest, text)
              if (e.key === 'Escape') onCancel()
            }}
            rows={5}
            placeholder={`A thought, a decision, a link…${readImage ? ' or paste a screenshot.' : ''}`}
            className="mt-2 w-full resize-none rounded-lg border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
          />
          {reading && <p className="mt-1 text-xs text-moon">{reading}</p>}
          <div className="mt-3 flex items-center gap-2 text-xs">
            <span className="text-faint">File in</span>
            <select
              value={dest}
              onChange={(e) => setPicked(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-edge bg-void px-2 py-1 text-suit focus:border-brand-edge focus:outline-none"
            >
              {options.map((p) => (
                <option key={p} value={p}>
                  {label(p)}
                  {p === suggestions[0] ? ' — best match' : ''}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-1 text-[11px] text-faint">Suggested from your notes on this computer — no AI is asked.</p>
        </div>
        <footer className="flex items-center justify-end gap-2 border-t border-edge px-4 py-3">
          <span className="mr-auto text-[11px] text-faint">Ctrl+Enter to save</span>
          <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-xs text-moon hover:text-suit">
            Cancel
          </button>
          <button
            onClick={() => onSave(dest, text)}
            disabled={!text.trim()}
            className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-40"
          >
            Save to {label(dest)}
          </button>
        </footer>
      </div>
    </div>
  )
}
