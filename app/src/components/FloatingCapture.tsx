// The Capture button floats over the note pane instead of taking room in the
// header. Drag it anywhere inside the pane; it remembers where you left it.
// Position is saved as a fraction of the free space (0..1 on each axis), so it
// stays in the same corner when the pane or window is resized.
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { GlowIcon } from './GlowIcon.tsx'

const KEY = 'xcape.captureButton.v1'
const DEFAULT = { x: 0, y: 1 } // bottom left
const DRAG_START = 4 // pointer travel before a press counts as a drag
const KEY_STEP = 0.05

type Spot = { x: number; y: number }

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n))
}

function loadSpot(): Spot {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Spot> | null
    if (raw && typeof raw.x === 'number' && typeof raw.y === 'number') return { x: clamp01(raw.x), y: clamp01(raw.y) }
  } catch {
    /* fall through to the default */
  }
  return DEFAULT
}

function saveSpot(s: Spot) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* not saved; it still works for this session */
  }
}

export function FloatingCapture({ onCapture }: { onCapture: () => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const [spot, setSpot] = useState<Spot>(loadSpot)
  const [free, setFree] = useState({ w: 0, h: 0, m: 16 })
  const [dragging, setDragging] = useState(false)
  const press = useRef<{ px: number; py: number; sx: number; sy: number; moved: boolean } | null>(null)
  const swallowClick = useRef(false)

  // Track the free space (pane size minus the button and a 1rem margin).
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => {
      const m = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const b = btn.current?.offsetWidth ?? 0
      setFree({ w: Math.max(0, el.clientWidth - b - 2 * m), h: Math.max(0, el.clientHeight - b - 2 * m), m })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  function onPointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    press.current = { px: e.clientX, py: e.clientY, sx: spot.x, sy: spot.y, moved: false }
  }

  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const p = press.current
    if (!p) return
    const dx = e.clientX - p.px
    const dy = e.clientY - p.py
    if (!p.moved && Math.hypot(dx, dy) < DRAG_START) return
    p.moved = true
    setDragging(true)
    setSpot({
      x: free.w ? clamp01(p.sx + dx / free.w) : p.sx,
      y: free.h ? clamp01(p.sy + dy / free.h) : p.sy,
    })
  }

  function onPointerUp() {
    const p = press.current
    press.current = null
    if (p?.moved) {
      swallowClick.current = true // the click that follows a drag is not a capture
      setDragging(false)
      setSpot((s) => {
        saveSpot(s)
        return s
      })
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    }
    let next: Spot | null = null
    if (e.key in moves) {
      const [dx, dy] = moves[e.key]
      next = { x: clamp01(spot.x + dx), y: clamp01(spot.y + dy) }
    } else if (e.key === 'Home') {
      next = DEFAULT
    }
    if (!next) return
    e.preventDefault()
    setSpot(next)
    saveSpot(next)
  }

  return (
    <div ref={wrap} className="pointer-events-none absolute inset-0 z-20">
      <button
        ref={btn}
        type="button"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onClick={() => {
          if (swallowClick.current) {
            swallowClick.current = false
            return
          }
          onCapture()
        }}
        title="Capture a thought or a screenshot. Drag to move. Arrow keys move it, Home puts it back."
        aria-label="Capture"
        style={{ left: free.m + spot.x * free.w, top: free.m + spot.y * free.h }}
        className={`pointer-events-auto absolute flex h-13 w-13 touch-none select-none items-center justify-center rounded-full border border-brand-edge bg-raised/90 shadow-[0_0_1.25rem_rgba(91,140,240,0.35)] backdrop-blur transition-[box-shadow,transform] hover:scale-105 hover:shadow-[0_0_1.75rem_rgba(91,140,240,0.55)] focus-visible:outline-2 focus-visible:outline-brand ${
          dragging ? 'scale-105 cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <GlowIcon name="camera" size={26} />
      </button>
    </div>
  )
}
