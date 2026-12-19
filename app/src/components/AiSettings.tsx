import { useState } from 'react'
import { MODEL_CHOICES } from '../lib/aiConfig.ts'
import type { AiConfig } from '../lib/aiConfig.ts'

const CUSTOM = '__custom__'

export function AiSettings({ config, onChange }: { config: AiConfig; onChange: (c: AiConfig) => void }) {
  const [show, setShow] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const hasKey = config.apiKey.trim().length > 0
  // Custom mode when the user chose it, or the saved id isn't in the curated list.
  const custom = customOpen || !MODEL_CHOICES.some((m) => m.id === config.model)

  return (
    <section className="shrink-0 rounded-lg border border-edge bg-panel p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-suit">AI model</h3>
        <span
          className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${
            hasKey ? 'border border-brand-edge bg-brand-dim text-brand' : 'border border-edge text-faint'
          }`}
        >
          {hasKey ? 'key set' : 'offline echo'}
        </span>
      </div>
      <p className="mt-1 text-xs text-faint">
        Bring your own OpenRouter key. It is stored only on this machine and never logged. Only redacted text — the exact text you
        approve in the gate — is ever sent.
      </p>
      <p className="mt-2 rounded-md border border-edge bg-void px-3 py-2 text-xs text-moon">
        <span className="font-semibold text-suit">Privacy tip:</span> Xcape already asks OpenRouter to use only providers that
        don't keep or train on your data. For a second lock, open your own OpenRouter account's privacy settings and turn on
        the <span className="text-suit">zero data retention (ZDR) only</span> option. Pay-as-you-go: add credit at
        openrouter.ai/settings/credits; a new account starts at $0.
      </p>

      <label className="mt-3 block text-xs text-moon">OpenRouter API key</label>
      <div className="mt-1 flex gap-2">
        <input
          type={show ? 'text' : 'password'}
          value={config.apiKey}
          onChange={(e) => onChange({ ...config, apiKey: e.target.value })}
          placeholder="sk-or-…"
          autoComplete="off"
          spellCheck={false}
          className="flex-1 rounded-md border border-edge bg-void px-3 py-2 font-mono text-xs text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
        />
        <button
          onClick={() => setShow((v) => !v)}
          className="rounded-md border border-edge px-2 text-xs text-moon hover:text-suit"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>

      <label className="mt-3 block text-xs text-moon">Model</label>
      <select
        value={custom ? CUSTOM : config.model}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setCustomOpen(true)
          } else {
            setCustomOpen(false)
            onChange({ ...config, model: e.target.value })
          }
        }}
        className="mt-1 w-full rounded-md border border-edge bg-void px-3 py-2 text-xs text-suit focus:border-brand-edge focus:outline-none"
      >
        {MODEL_CHOICES.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} — {m.note}
          </option>
        ))}
        <option value={CUSTOM}>Custom model id…</option>
      </select>
      {custom && (
        <input
          value={config.model}
          onChange={(e) => onChange({ ...config, model: e.target.value })}
          placeholder="provider/model-id"
          autoComplete="off"
          spellCheck={false}
          className="mt-2 w-full rounded-md border border-edge bg-void px-3 py-2 font-mono text-xs text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
        />
      )}
      <p className="mt-1 text-xs text-faint">
        Prices are USD per 1M tokens (input / output). Switch any time here or from the AI pane. Custom: any id from
        openrouter.ai/models. If a send fails with a model error, pick another model.
        {hasKey ? '' : ' Without a key, the offline echo is used.'}
      </p>

      <label className="mt-3 block text-xs text-moon">Accountability tone</label>
      <div className="mt-1 flex gap-1">
        {(['gentle', 'balanced', 'relentless'] as const).map((t) => (
          <button
            key={t}
            onClick={() => onChange({ ...config, tone: t })}
            className={`flex-1 rounded-md border px-2 py-1.5 text-xs capitalize transition ${
              config.tone === t ? 'border-brand-edge bg-brand-dim text-brand' : 'border-edge text-moon hover:text-suit'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-faint">
        How hard the AI holds you to your commitments. Gentle encourages; relentless won't accept vague answers.
      </p>
    </section>
  )
}
