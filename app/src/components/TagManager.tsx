import { useState } from 'react'

export type UserTag = { value: string; type: string; aliases: string[] }

const TYPES = ['TERM', 'CLIENT', 'PERSON', 'PROJECT']

// Drop blanks, de-dupe, and never let an alias equal the value itself.
function cleanAliases(value: string, raw: string[]): string[] {
  const seen = new Set([value.toLowerCase()])
  const out: string[] = []
  for (const a of raw) {
    const s = a.trim()
    if (!s) continue
    const k = s.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
  }
  return out
}

export function TagManager({
  tags,
  onChange,
  pendingValue,
  onConsumePending,
}: {
  tags: UserTag[]
  onChange: (next: UserTag[]) => void
  /** Text the user selected in the editor, offered as a one-click tag. */
  pendingValue: string
  onConsumePending: () => void
}) {
  const [value, setValue] = useState('')
  const [type, setType] = useState('CLIENT')
  const [aliases, setAliases] = useState('')

  // Add a tag — or MERGE into an existing one with the same name (so you can
  // attach aliases to a tag you already created, instead of it silently
  // refusing the duplicate).
  function add(v: string, t: string, al: string[]) {
    const val = v.trim()
    if (!val) return
    const clean = cleanAliases(val, al)
    const idx = tags.findIndex((x) => x.value.toLowerCase() === val.toLowerCase())
    if (idx >= 0) {
      const existing = tags[idx]
      const merged = Array.from(new Set([...existing.aliases, ...clean]))
      const next = [...tags]
      next[idx] = { value: existing.value, type: t, aliases: merged }
      onChange(next)
    } else {
      onChange([...tags, { value: val, type: t, aliases: clean }])
    }
  }

  function addFromForm() {
    add(value, type, aliases.split(',').map((s) => s.trim()).filter(Boolean))
    setValue('')
    setAliases('')
  }

  return (
    <section className="rounded-lg border border-edge bg-panel p-4">
      <h2 className="text-sm font-semibold tracking-wide text-suit">Your tags</h2>
      <p className="mt-1 text-xs text-faint">
        Redacted before the automatic wall runs. Aliases are declared, never guessed.
      </p>

      {/* quick-tag the current editor selection */}
      {pendingValue && (
        <div className="mt-3 rounded-md border border-brand-edge bg-brand-dim p-2">
          <div className="truncate text-xs text-suit">
            Tag selection <span className="font-mono text-brand">“{pendingValue}”</span> as:
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {TYPES.map((t) => (
              <button
                key={t}
                onClick={() => {
                  add(pendingValue, t, [])
                  onConsumePending()
                }}
                className="rounded bg-raised px-2 py-0.5 text-[10px] font-medium text-moon hover:text-brand"
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* add-a-tag form — now at the top, clearly labelled */}
      <div className="mt-3 rounded-md border border-edge bg-raised/40 p-3">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-faint">Add a tag</div>
        <div className="space-y-2">
          <div className="flex gap-2">
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="rounded-md border border-edge bg-void px-2 py-1.5 text-xs text-moon"
              aria-label="tag type"
            >
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addFromForm()}
              placeholder="Name / term (e.g. Acme Bank)"
              className="flex-1 rounded-md border border-edge bg-void px-2 py-1.5 text-xs text-suit placeholder:text-moon"
            />
          </div>
          <div>
            <input
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addFromForm()}
              placeholder="Aliases — other spellings, comma-separated"
              className="w-full rounded-md border border-edge bg-void px-2 py-1.5 text-xs text-suit placeholder:text-moon"
            />
            <p className="mt-1 text-[10px] text-faint">
              Same entity, other spellings (e.g. <span className="text-moon">Acme, ACME Ltd</span>). All collapse to one placeholder.
            </p>
          </div>
          <button
            onClick={addFromForm}
            disabled={!value.trim()}
            className="w-full rounded-md bg-brand py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add tag
          </button>
        </div>
      </div>

      {/* current tags */}
      <div className="mt-3 border-t border-edge pt-3">
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">
          Tagged ({tags.length})
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tags.length === 0 && <span className="text-xs text-faint">No tags yet.</span>}
          {tags.map((t, i) => (
            <span
              key={`${t.value}-${i}`}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-edge bg-raised py-0.5 pl-2 pr-1 text-xs"
            >
              <span className="text-[9px] font-semibold uppercase text-earth">{t.type}</span>
              <span className="text-suit">{t.value}</span>
              {t.aliases.length > 0 && (
                <span className="truncate text-faint" title={t.aliases.join(', ')}>
                  · {t.aliases.join(', ')}
                </span>
              )}
              <button
                onClick={() => onChange(tags.filter((_, j) => j !== i))}
                className="rounded-full px-1 text-faint hover:text-danger"
                aria-label={`remove ${t.value}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
