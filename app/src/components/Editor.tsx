import { useRef } from 'react'

export function Editor({
  value,
  onChange,
  onSelect,
  busy,
}: {
  value: string
  onChange: (v: string) => void
  onSelect: (selected: string) => void
  busy: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  function captureSelection() {
    const el = ref.current
    if (!el) return
    const sel = el.value.slice(el.selectionStart, el.selectionEnd).trim()
    if (sel) onSelect(sel)
  }

  return (
    <div className="rounded-lg border border-edge bg-panel p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-wide text-suit">Compose</h2>
        <span className="text-xs text-faint">
          Select any text, then tag it on the right before sending.
        </span>
      </div>
      <textarea
        ref={ref}
        value={value}
        disabled={busy}
        onChange={(e) => onChange(e.target.value)}
        onMouseUp={captureSelection}
        onKeyUp={captureSelection}
        placeholder="Write what you'd ask the model. Secrets get stripped before it ever sees them."
        className="h-48 w-full resize-y rounded-md border border-edge bg-void p-3 font-mono text-sm leading-relaxed text-suit placeholder:text-moon focus:border-brand-edge focus:outline-none disabled:opacity-60"
      />
    </div>
  )
}
