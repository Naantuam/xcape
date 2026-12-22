import { useState } from 'react'
import type { PrepareResult } from '@engine'
import { identityLine, NO_SIGNATURE } from '../lib/exportDoc.ts'
import type { Identity, Signature } from '../lib/exportDoc.ts'

export type ExportFormat = 'copy' | 'pdf' | 'md'

/**
 * Choose what leaves and how. `safe` is the share-safe redaction result for
 * this note (computed by the caller with the same engine as the AI path), so
 * the dialog can show what will be hidden — and refuse if the engine failed
 * closed.
 */
export function ExportDialog({
  noteTitle,
  safe,
  hidden,
  identity,
  onIdentity,
  onCancel,
  onExport,
}: {
  noteTitle: string
  safe: PrepareResult
  hidden: number
  /** Saved name/company (encrypted with the workspace). */
  identity: Identity
  onIdentity: (id: Identity) => void
  onCancel: () => void
  onExport: (format: ExportFormat, shareSafe: boolean, sig: Signature) => void
}) {
  // One click: share-safe + copy is the default path.
  const [format, setFormat] = useState<ExportFormat>('copy')
  const [sig, setSig] = useState<Signature>(NO_SIGNATURE)
  const [signOpen, setSignOpen] = useState(false)
  const who = identityLine(identity, sig)
  const safeBlocked = safe.blocked
  // Never let "share-safe" look selected when it can't be produced — the
  // export would silently fall back to the original.
  const [shareSafe, setShareSafe] = useState(!safeBlocked)
  const warn = shareSafe && !safeBlocked && safe.warnings.length > 0

  const opt = (active: boolean) =>
    `flex-1 rounded-md border px-3 py-2 text-left text-xs transition ${
      active ? 'border-brand-edge bg-brand-dim text-brand' : 'border-edge text-moon hover:text-suit'
    }`

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onClick={onCancel}>
      <div className="my-auto w-full max-w-md rounded-xl border border-edge-strong bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-edge px-5 py-3">
          <h2 className="text-sm font-semibold text-suit">Share “{noteTitle}”</h2>
          <button onClick={onCancel} className="text-faint hover:text-suit" aria-label="close">
            ×
          </button>
        </header>

        <div className="space-y-4 px-5 py-4">
          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">Version</div>
            <div className="flex gap-2">
              <button className={opt(shareSafe)} onClick={() => setShareSafe(true)} disabled={safeBlocked}>
                <div className="font-medium">Share-safe</div>
                <div className="mt-0.5 opacity-80">
                  {safeBlocked ? 'Unavailable — see below' : `${hidden} sensitive value${hidden === 1 ? '' : 's'} replaced with labels`}
                </div>
              </button>
              <button className={opt(!shareSafe)} onClick={() => setShareSafe(false)}>
                <div className="font-medium">Original</div>
                <div className="mt-0.5 opacity-80">Real values — for you only</div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">Format</div>
            <div className="flex gap-2">
              <button className={opt(format === 'copy')} onClick={() => setFormat('copy')}>
                <div className="font-medium">Copy text</div>
                <div className="mt-0.5 opacity-80">Paste it into an email, chat or doc</div>
              </button>
              <button className={opt(format === 'pdf')} onClick={() => setFormat('pdf')}>
                <div className="font-medium">PDF</div>
                <div className="mt-0.5 opacity-80">Opens the print dialog — choose “Save as PDF” (on Linux: “Print to File”)</div>
              </button>
              <button className={opt(format === 'md')} onClick={() => setFormat('md')}>
                <div className="font-medium">Markdown</div>
                <div className="mt-0.5 opacity-80">Saved to the exports/ folder</div>
              </button>
            </div>
          </div>

          {safeBlocked && (
            <div className="rounded-md border border-danger/50 bg-danger-dim p-2 text-xs text-danger">
              The redaction engine failed closed on this note, so a share-safe copy can't be made.
              {safe.reason && <div className="mt-1 font-mono opacity-80">{safe.reason}</div>}
            </div>
          )}
          {warn && (
            <div className="rounded-md border border-visor-edge bg-visor-dim p-2 text-xs text-visor">
              <strong>Check before sharing:</strong> something may still look sensitive after redaction.
              <ul className="mt-1 space-y-0.5">
                {safe.warnings.map((w, i) => (
                  <li key={i}>
                    {w.reason}: <span className="font-mono opacity-80">{w.snippet}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shareSafe && !safeBlocked && (
            <p className="text-xs text-moon">
              Only tagged items and detected secrets (emails, phone numbers, keys, passwords…) are hidden. Tag client and
              people names, or switch to Ultra privacy, before sharing.
            </p>
          )}
          {!shareSafe && (
            <p className="text-xs text-visor">The original contains your real values. Don't share it unless you mean to.</p>
          )}
          {/* Identity: off unless ticked for THIS share (req #11). */}
          <div>
            <button onClick={() => setSignOpen((o) => !o)} className="text-xs text-moon hover:text-suit">
              {signOpen ? '▾' : '▸'} Sign it {who ? <span className="text-brand">· {who}</span> : <span className="text-faint">· off</span>}
            </button>
            {signOpen && (
              <div className="mt-2 space-y-2 rounded-md border border-edge bg-void p-2 text-xs">
                {(
                  [
                    ['name', 'Your name'],
                    ['company', 'Company'],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sig[k]}
                      disabled={!identity[k].trim()}
                      onChange={(e) => setSig({ ...sig, [k]: e.target.checked })}
                    />
                    <input
                      value={identity[k]}
                      onChange={(e) => {
                        onIdentity({ ...identity, [k]: e.target.value })
                        if (!e.target.value.trim()) setSig((s) => ({ ...s, [k]: false }))
                      }}
                      placeholder={label}
                      className="flex-1 rounded border border-edge bg-panel px-2 py-1 text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
                    />
                  </label>
                ))}
                <label className="flex items-center gap-2">
                  <span className="w-[13px]" />
                  <input
                    value={sig.recipient}
                    onChange={(e) => setSig({ ...sig, recipient: e.target.value })}
                    placeholder="Prepared for (optional, this share only)"
                    className="flex-1 rounded border border-edge bg-panel px-2 py-1 text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
                  />
                </label>
                <p className="text-[11px] text-faint">
                  Added to the footer as you typed it — it is not redacted, even in a share-safe copy. Saved name and company stay
                  encrypted in this workspace.
                </p>
              </div>
            )}
          </div>
          {!who && <p className="text-[11px] text-faint">No name, email or organisation is added — the footer is the date only.</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t border-edge px-5 py-3">
          <button onClick={onCancel} className="rounded-md border border-edge px-3 py-1.5 text-sm text-moon hover:bg-raised">
            Cancel
          </button>
          <button
            onClick={() => onExport(format, shareSafe && !safeBlocked, sig)}
            className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-void hover:bg-brand/90"
          >
            {(warn ? 'Anyway — ' : '') + (format === 'copy' ? 'Copy' : format === 'pdf' ? 'Save PDF' : 'Save Markdown')}
          </button>
        </footer>
      </div>
    </div>
  )
}
