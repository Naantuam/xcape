import { useEffect, useRef, useState } from 'react'
import { GlowIcon } from './GlowIcon.tsx'

type Rect = { x: number; y: number; w: number; h: number } // fractions of the image, 0..1

/** Cut a region out of an image, in its full resolution. */
async function cropBlob(blob: Blob, r: Rect): Promise<Blob> {
  const bmp = await createImageBitmap(blob)
  const sx = Math.round(r.x * bmp.width)
  const sy = Math.round(r.y * bmp.height)
  const sw = Math.max(1, Math.round(r.w * bmp.width))
  const sh = Math.max(1, Math.round(r.h * bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = sw
  canvas.height = sh
  canvas.getContext('2d')!.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh)
  bmp.close()
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not cut the image'))), 'image/jpeg', 0.92))
}

/**
 * The step after every screenshot, before it's saved: drag a box around the
 * part you want, or use the full picture. Enter = the box if drawn, else the
 * full picture; Esc = cancel.
 */
export function ImageCropper({
  blob,
  noun = 'screenshot',
  onDone,
  onCancel,
}: {
  blob: Blob
  /** What's being trimmed, for the button: "Use full screenshot" / "Use full image". */
  noun?: string
  onDone: (cut: Blob, wasCut: boolean) => void
  onCancel: () => void
}) {
  const [url, setUrl] = useState('')
  const [rect, setRect] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)

  // Load the picture as data (stays in memory only; nothing to free later).
  useEffect(() => {
    let live = true
    const r = new FileReader()
    r.onload = () => live && setUrl(String(r.result))
    r.readAsDataURL(blob)
    return () => {
      live = false
      r.abort()
    }
  }, [blob])

  const pos = (e: React.PointerEvent) => {
    const b = imgRef.current!.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)),
      y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)),
    }
  }

  async function finish(useRect: boolean) {
    const r = useRect ? rect : null
    if (!r || r.w < 0.01 || r.h < 0.01) return onDone(blob, false)
    setBusy(true)
    try {
      onDone(await cropBlob(blob, r), true)
    } catch {
      onDone(blob, false)
    }
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCancel()
      }
      if (e.key === 'Enter') void finish(true)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })

  const pct = (n: number) => `${n * 100}%`
  const hasBox = !!rect && rect.w >= 0.01 && rect.h >= 0.01

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/90" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-3 px-4 py-2 text-xs text-suit">
        <span className="flex items-center gap-2 font-medium">
          <GlowIcon name="scissors" /> Drag a box around the part you want
        </span>
        <span className="text-faint">{hasBox ? 'Drag again to redo.' : `Or use the full ${noun}.`}</span>
        <span className="ml-auto flex gap-2">
          <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-moon hover:text-suit">
            Cancel
          </button>
          <button
            onClick={() => void finish(false)}
            disabled={busy}
            className={`rounded-md px-3 py-1.5 disabled:opacity-40 ${hasBox ? 'border border-edge hover:bg-white/5' : 'bg-brand font-medium text-void'}`}
          >
            Use full {noun}
            {hasBox ? '' : ' ↵'}
          </button>
          <button
            onClick={() => void finish(true)}
            disabled={busy || !hasBox}
            className={`rounded-md px-3 py-1.5 disabled:opacity-40 ${hasBox ? 'bg-brand font-medium text-void' : 'border border-edge'}`}
          >
            Use selection{hasBox ? ' ↵' : ''}
          </button>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <div
          className="relative cursor-crosshair select-none touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            const p = pos(e)
            start.current = p
            setRect({ x: p.x, y: p.y, w: 0, h: 0 })
          }}
          onPointerMove={(e) => {
            if (!start.current) return
            const p = pos(e)
            const s = start.current
            setRect({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) })
          }}
          onPointerUp={() => {
            start.current = null
          }}
        >
          <img ref={imgRef} src={url || undefined} alt="Screenshot to cut" draggable={false} className="block max-h-[calc(100vh-5rem)] max-w-full" />
          {rect && rect.w > 0 && (
            <>
              {/* dim everything outside the box */}
              <div className="pointer-events-none absolute inset-x-0 top-0 bg-black/55" style={{ height: pct(rect.y) }} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55" style={{ height: pct(1 - rect.y - rect.h) }} />
              <div
                className="pointer-events-none absolute left-0 bg-black/55"
                style={{ top: pct(rect.y), height: pct(rect.h), width: pct(rect.x) }}
              />
              <div
                className="pointer-events-none absolute right-0 bg-black/55"
                style={{ top: pct(rect.y), height: pct(rect.h), width: pct(1 - rect.x - rect.w) }}
              />
              <div
                className="pointer-events-none absolute border-2 border-brand"
                style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
