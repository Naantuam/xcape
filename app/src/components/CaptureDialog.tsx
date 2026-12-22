import { useEffect, useMemo, useRef, useState } from 'react'
import { suggestDestinations, INBOX } from '../lib/capture.ts'
import type { NoteText } from '../lib/capture.ts'
import { canScreenshot, captureScreen, captureWindow, listWindows, screenshotsAllowed, allowScreenshots } from '../lib/screenCapture.ts'
import type { CapWindow } from '../lib/screenCapture.ts'
import { ImageCropper } from './ImageCropper.tsx'
import { GlowIcon } from './GlowIcon.tsx'

/** An image grabbed in this capture: kept on this computer, stored encrypted on save. */
export type CapturedImage = { key: string; blob: Blob; label: string; url: string; /** text read from it, added to the box */ ocr: string }

/** Where a capture goes: an existing note, or a new one (`new: true`). */
export type CaptureDest = { path: string; new?: boolean }

const time = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Capture (req #2, #3), in the order you work:
 *   1. Grab — a screenshot (an area you cut out, or the whole screen; Xcape
 *      steps aside), another app's window, an image file, a drop or a paste. Text in images is read on this
 *      computer and added below.
 *   2. Write — the thought, decision or reminder around it.
 *   3. File it — Xcape suggests the note it belongs in (locally, no AI).
 * Images never leave the computer; they're stored encrypted with the note.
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
  onSave: (dest: CaptureDest, text: string, images: CapturedImage[]) => void
  onCancel: () => void
  /** Local OCR: image → text. Undefined while unavailable. */
  readImage?: (img: Blob) => Promise<string>
}) {
  const [step, setStep] = useState<'grab' | 'file'>('grab')
  const [text, setText] = useState('')
  const [images, setImages] = useState<CapturedImage[]>([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  type Kind = 'screen' | 'window'
  const [cutting, setCutting] = useState<null | { blob: Blob; label: string; replace?: string; noun?: string }>(null)
  // The ▾ list: apps open right now (null = closed).
  const [windows, setWindows] = useState<CapWindow[] | 'loading' | null>(null)
  const [newName, setNewName] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const desktop = canScreenshot()

  // Free thumbnail URLs when the dialog closes.
  const imagesRef = useRef(images)
  useEffect(() => {
    imagesRef.current = images
  }, [images])
  useEffect(() => () => imagesRef.current.forEach((i) => URL.revokeObjectURL(i.url)), [])

  const suggestions = useMemo(() => suggestDestinations(text, notes), [text, notes])
  const hasContent = !!text.trim() || images.length > 0

  // Read the text in an image on this computer and add it to the box.
  async function readInto(key: string, blob: Blob, label: string) {
    if (!readImage) return
    setStatus(`Reading “${label}” on this computer…`)
    try {
      const found = (await readImage(blob)).trim()
      if (found) {
        setText((t) => (t.trim() ? `${t.trim()}\n\n${found}` : found))
        setImages((all) => all.map((i) => (i.key === key ? { ...i, ocr: found } : i)))
      }
      setStatus(found ? '' : `No text found in “${label}” — the image is kept.`)
    } catch (e) {
      setStatus(`Couldn't read “${label}”: ${e instanceof Error ? e.message : String(e)} — the image is kept.`)
    }
  }

  async function addImage(blob: Blob, label: string) {
    const img: CapturedImage = { key: crypto.randomUUID(), blob, label, url: URL.createObjectURL(blob), ocr: '' }
    setImages((all) => [...all, img])
    await readInto(img.key, blob, label)
  }

  // A cut was made: add it, or replace the image it was cut from (and its text).
  async function onCut(blob: Blob, wasCut: boolean) {
    const c = cutting!
    setCutting(null)
    if (!c.replace) return addImage(blob, c.label)
    if (!wasCut) return
    const old = images.find((i) => i.key === c.replace)
    if (!old) return
    URL.revokeObjectURL(old.url)
    if (old.ocr) setText((t) => t.replace(old.ocr, '').replace(/\n{3,}/g, '\n\n').trim())
    setImages((all) => all.map((i) => (i.key === old.key ? { ...i, blob, url: URL.createObjectURL(blob), ocr: '' } : i)))
    await readInto(old.key, blob, old.label)
  }

  async function grab(kind: Kind, win?: CapWindow) {
    setBusy(true)
    try {
      // First time: a native dialog asks (Rust keeps the answer and enforces it).
      if (!(await screenshotsAllowed()) && !(await allowScreenshots())) return
      // Every screenshot goes to the select step first: trim it, or use it full.
      if (kind === 'screen') setCutting({ blob: await captureScreen(), label: `Screenshot ${time()}` })
      else if (win) {
        setWindows(null)
        setCutting({ blob: await captureWindow(win.id), label: `${win.app || win.title} ${time()}` })
      } else {
        setStatus('')
        setWindows('loading')
        setWindows(await listWindows())
      }
    } catch (e) {
      setWindows(null)
      setStatus(`Couldn't take the screenshot: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const img = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))?.getAsFile()
    if (img) {
      e.preventDefault()
      void addImage(img, `Pasted image ${time()}`)
    }
  }

  function onDrop(e: React.DragEvent) {
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    files.forEach((f) => void addImage(f, f.name.replace(/\.[^.]+$/, '')))
  }

  const label = (p: string) => (p === INBOX ? 'Inbox' : p.replace(/\.md$/, ''))
  const btn =
    'flex items-center gap-1.5 rounded-lg border border-edge bg-void px-3 py-1.5 text-xs text-white transition hover:border-brand-edge disabled:cursor-not-allowed disabled:opacity-50'

  // Destinations, best first: suggestions, the open note, Inbox.
  const dests = [...new Set([...suggestions, ...(activePath ? [activePath] : []), INBOX])]

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[10vh] backdrop-blur-sm"
      onClick={onCancel}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-edge-strong bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
      >
        {cutting && <ImageCropper blob={cutting.blob} noun={cutting.noun} onDone={(b, cut) => void onCut(b, cut)} onCancel={() => setCutting(null)} />}
        {step === 'grab' ? (
          <>
            <div className="p-4">
              <h2 className="text-sm font-semibold text-suit">Capture</h2>

              {/* 1. Grab */}
              <div className="mt-3 flex flex-wrap gap-2">
                {desktop && (
                  <div className="relative flex">
                    <button
                      onClick={() => void grab('screen')}
                      disabled={busy}
                      className={`${btn} rounded-r-none`}
                      title="Xcape steps aside and takes the screen you had open; then pick the part you want, or use it full"
                    >
                      <GlowIcon name="camera" /> Screenshot
                    </button>
                    <button
                      onClick={() => (windows ? setWindows(null) : void grab('window'))}
                      disabled={busy}
                      aria-label="Screenshot one open app"
                      title="Screenshot one open app"
                      aria-expanded={!!windows}
                      className={`${btn} rounded-l-none border-l-0 px-2`}
                    >
                      <GlowIcon name="chevron" size={14} />
                    </button>
                    {windows && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setWindows(null)} />
                        <div className="absolute left-0 top-full z-20 mt-1 max-h-64 w-80 overflow-y-auto rounded-lg border border-edge bg-panel py-1 shadow-xl">
                          <p className="px-3 pb-1 pt-1.5 text-[11px] uppercase tracking-wide text-faint">Open apps</p>
                          {windows === 'loading' && <p className="px-3 py-2 text-xs text-faint">Looking…</p>}
                          {windows !== 'loading' && windows.length === 0 && <p className="px-3 py-2 text-xs text-faint">No other apps are open.</p>}
                          {windows !== 'loading' &&
                            windows.map((w) => (
                              <button
                                key={w.id}
                                onClick={() => void grab('window', w)}
                                className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-white/5"
                              >
                                <GlowIcon name="window" glow={false} />
                                <span className="min-w-0">
                                  <span className="block truncate text-xs text-suit">{w.title}</span>
                                  {w.app && <span className="block truncate text-[11px] text-faint">{w.app}</span>}
                                </span>
                              </button>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
                <button onClick={() => fileRef.current?.click()} disabled={busy} className={btn}>
                  <GlowIcon name="image" /> Image file
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])]
                    e.target.value = ''
                    files.forEach((f) => void addImage(f, f.name.replace(/\.[^.]+$/, '')))
                  }}
                />
              </div>

              {images.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {images.map((i) => (
                    <div key={i.key} className="group relative">
                      <img src={i.url} alt={i.label} title={i.label} className="h-16 w-24 rounded-md border border-edge object-cover" />
                      <button
                        onClick={() => setCutting({ blob: i.blob, label: i.label, replace: i.key, noun: 'image' })}
                        aria-label={`Cut ${i.label}`}
                        title="Cut out the part you want"
                        className="absolute bottom-1 left-1 hidden items-center gap-1 rounded bg-void/90 px-1.5 text-[11px] text-white ring-1 ring-edge group-hover:flex"
                      >
                        <GlowIcon name="scissors" size={11} glow={false} /> cut
                      </button>
                      <button
                        onClick={() => {
                          URL.revokeObjectURL(i.url)
                          setImages((all) => all.filter((x) => x.key !== i.key))
                        }}
                        aria-label={`Remove ${i.label}`}
                        className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 rounded-full bg-void text-[11px] text-white ring-1 ring-edge group-hover:block"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* 2. Write */}
              <textarea
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={onPaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && hasContent) setStep('file')
                }}
                rows={5}
                placeholder="A thought, a decision, a reminder, an idea… or drop / paste an image."
                className="mt-3 w-full resize-none rounded-lg border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
              />
              {status && <p className="mt-1 text-xs text-moon">{status}</p>}
              <p className="mt-1 text-[11px] text-faint">Images and their text stay on this computer. Images are stored encrypted.</p>
            </div>
            <footer className="flex items-center justify-end gap-2 border-t border-edge px-4 py-3">
              <span className="mr-auto text-[11px] text-faint">Ctrl+Enter for next</span>
              <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-xs text-moon hover:text-suit">
                Cancel
              </button>
              <button
                onClick={() => setStep('file')}
                disabled={!hasContent || busy}
                className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-40"
              >
                Next: file it →
              </button>
            </footer>
          </>
        ) : (
          <>
            {/* 3. File it */}
            <div className="p-4">
              <h2 className="text-sm font-semibold text-suit">Where does this go?</h2>
              <p className="mt-0.5 text-[11px] text-faint">Suggested from your notes on this computer — no AI is asked.</p>
              <div className="mt-3 space-y-1.5">
                {dests.map((p, i) => (
                  <button
                    key={p}
                    onClick={() => onSave({ path: p }, text, images)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition ${
                      i === 0 ? 'border-brand-edge bg-brand-dim text-white' : 'border-edge text-suit hover:border-brand-edge'
                    }`}
                  >
                    <span className="truncate">{label(p)}</span>
                    <span className="ml-2 shrink-0 text-[11px] text-faint">
                      {p === suggestions[0] ? 'best match' : p === activePath ? 'open note' : p === INBOX ? 'sort later' : 'also matches'}
                    </span>
                  </button>
                ))}
                {newName === null ? (
                  <button
                    onClick={() => setNewName('')}
                    className="w-full rounded-lg border border-dashed border-edge px-3 py-2 text-left text-sm text-moon hover:border-brand-edge hover:text-suit"
                  >
                    + New note…
                  </button>
                ) : (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      // eslint-disable-next-line no-control-regex
                      const name = newName.replace(/[\\/:*?"<>|#\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
                      if (name) onSave({ path: `${name}.md`, new: true }, text, images)
                    }}
                  >
                    <input
                      autoFocus
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="New note name"
                      className="min-w-0 flex-1 rounded-lg border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
                    />
                    <button type="submit" disabled={!newName.trim()} className="rounded-lg bg-brand px-3 text-xs font-medium text-void disabled:opacity-40">
                      Create
                    </button>
                  </form>
                )}
              </div>
            </div>
            <footer className="flex items-center gap-2 border-t border-edge px-4 py-3">
              <button onClick={() => setStep('grab')} className="rounded-md px-3 py-1.5 text-xs text-moon hover:text-suit">
                ← Back
              </button>
              <span className="ml-auto text-[11px] text-faint">
                {images.length ? `${images.length} image${images.length === 1 ? '' : 's'} · ` : ''}
                {text.trim() ? `${text.trim().split(/\s+/).length} words` : 'no text'}
              </span>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
