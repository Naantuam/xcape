import { useEffect, useRef, useState } from 'react'

export type ProviderOption = {
  id: string
  label: string
  /** Short detail under the name (price, "nothing leaves this computer"). */
  note?: string
  /** Why it can't be picked right now; set = shown greyed out. */
  disabled?: string
}

// Model choice in the app's own style (the native <select> renders as a white
// system widget on Linux). Sits under the message box and opens upwards.
export function ModelPicker({
  options,
  value,
  onChange,
  online,
}: {
  options: ProviderOption[]
  value: string
  onChange: (id: string) => void
  online: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = options.find((o) => o.id === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const local = options.filter((o) => o.id === 'echo')
  const cloud = options.filter((o) => o.id !== 'echo')

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={online ? 'Redacted text goes to this model' : 'Offline — nothing leaves this computer'}
        className={`flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition ${
          open ? 'border-brand-edge bg-raised text-suit' : 'border-transparent text-moon hover:border-edge hover:bg-panel hover:text-suit'
        }`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${online ? 'bg-visor' : 'bg-brand'}`} />
        <span className="truncate">{current?.label}</span>
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 opacity-60" aria-hidden="true">
          <path d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute bottom-full left-0 z-40 mb-1 max-h-[60vh] w-72 overflow-y-auto rounded-lg border border-edge-strong bg-panel p-1 shadow-2xl"
        >
          <Group title="On this computer" items={local} value={value} pick={(id) => (onChange(id), setOpen(false))} />
          <Group title="OpenRouter · private routing" items={cloud} value={value} pick={(id) => (onChange(id), setOpen(false))} />
        </div>
      )}
    </div>
  )
}

function Group({
  title,
  items,
  value,
  pick,
}: {
  title: string
  items: ProviderOption[]
  value: string
  pick: (id: string) => void
}) {
  if (items.length === 0) return null
  const reason = items.every((i) => i.disabled) ? items[0].disabled : undefined
  return (
    <div className="py-1">
      <div className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-faint">{title}</div>
      {reason && <div className="mx-2 mb-1 rounded border border-visor-edge/60 bg-visor-dim/60 px-2 py-1 text-[11px] text-visor">{reason}</div>}
      {items.map((o) => {
        const selected = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            role="option"
            aria-selected={selected}
            aria-disabled={!!o.disabled}
            disabled={!!o.disabled}
            title={o.disabled}
            onClick={() => pick(o.id)}
            className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition ${
              o.disabled ? 'cursor-not-allowed opacity-40' : selected ? 'bg-brand-dim' : 'hover:bg-raised'
            }`}
          >
            <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${selected ? 'bg-brand' : 'bg-transparent'}`} />
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-xs ${selected ? 'text-brand' : 'text-suit'}`}>{o.label}</span>
              {o.note && <span className="block truncate text-[11px] text-faint">{o.note}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
