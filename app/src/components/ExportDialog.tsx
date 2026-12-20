import { useState } from 'react'
import type { PrepareResult } from '@engine'

export type ExportFormat = 'pdf' | 'md'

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
  onCancel,
  onExport,
}: {
  noteTitle: string
  safe: PrepareResult
  hidden: number
  onCancel: () => void
  onExport: (format: ExportFormat, shareSafe: boolean) => void
}) {
  const [format, setFormat] = useState<ExportFormat>('pdf')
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCancel}>
      <div className="w-full max-w-md rounded-xl border border-edge-strong bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-edge px-5 py-3">
          <h2 className="text-sm font-semibold text-suit">Export “{noteTitle}”</h2>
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
          <p className="text-[11px] text-faint">No name, email or organisation is added — the footer is the date only.</p>
        </div>

        <footer className="flex justify-end gap-2 border-t border-edge px-5 py-3">
          <button onClick={onCancel} className="rounded-md border border-edge px-3 py-1.5 text-sm text-moon hover:bg-raised">
            Cancel
          </button>
          <button
            onClick={() => onExport(format, shareSafe && !safeBlocked)}
            className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-void hover:bg-brand/90"
          >
            {warn ? 'Export anyway' : 'Export'}
          </button>
        </footer>
      </div>
    </div>
  )
}
