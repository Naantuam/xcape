import { useState } from 'react'
import { DATA_CLASSES } from '@engine'
import type { Settings } from '@engine'

function effective(cls: { cls: string; general: boolean; ultra: boolean }, s: Settings): boolean {
  const o = s.overrides[cls.cls]
  if (o !== undefined) return o
  return s.mode === 'ultra' ? cls.ultra : cls.general
}

export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: Settings
  onChange: (next: Settings) => void
}) {
  const [open, setOpen] = useState(false)

  function toggleClass(cls: string, on: boolean) {
    onChange({ ...settings, overrides: { ...settings.overrides, [cls]: on } })
  }
  function clearOverride(cls: string) {
    const next = { ...settings.overrides }
    delete next[cls]
    onChange({ ...settings, overrides: next })
  }

  const onCount = DATA_CLASSES.filter((c) => effective(c, settings)).length

  return (
    <section className="shrink-0 rounded-lg border border-edge bg-panel">
      {/* collapsed summary — always visible, glanceable */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <span className="text-sm font-semibold tracking-wide text-suit">Redaction policy</span>
        <span className="ml-auto flex items-center gap-2 text-[11px] text-faint">
          <span>{onCount}/{DATA_CLASSES.length} classes</span>
          <span className={settings.failClosed ? 'text-brand' : 'text-visor'}>
            {settings.failClosed ? 'fail-closed' : 'fail-open'}
          </span>
          <span className={`transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
        </span>
      </button>

      {open && (
        <div className="border-t border-edge px-4 pb-4 pt-3">
          <p className="text-xs text-faint">What the wall strips before anything can be sent.</p>

          <label className="mt-3 flex items-start gap-3 rounded-md border border-edge bg-raised p-3">
            <input
              type="checkbox"
              checked={settings.failClosed}
              onChange={(e) => onChange({ ...settings, failClosed: e.target.checked })}
              className="mt-0.5 accent-brand"
            />
            <span>
              <span className="block text-sm text-suit">Fail-closed</span>
              <span className="block text-xs text-faint">
                Block the send when residual risk is detected and not approved.
              </span>
            </span>
          </label>

          <div className="mt-3 space-y-0.5">
            {DATA_CLASSES.map((c) => {
              const on = effective(c, settings)
              const overridden = settings.overrides[c.cls] !== undefined
              return (
                <div
                  key={c.cls}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-raised"
                >
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => toggleClass(c.cls, e.target.checked)}
                      className="accent-brand"
                    />
                    <span className="text-sm text-moon">{c.label}</span>
                  </label>
                  {overridden && (
                    <button
                      onClick={() => clearOverride(c.cls)}
                      className="text-[10px] uppercase tracking-wide text-faint hover:text-earth"
                      title="Reset to this mode's default"
                    >
                      reset
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
