import type { PrepareResult } from '@engine'
import type { ModelAdapter } from '../lib/model.ts'
import { withPlaceholders } from '../lib/highlight.tsx'

export function PreviewDialog({
  result,
  adapter,
  busy,
  onCancel,
  onConfirm,
  memory = [],
  goal = null,
}: {
  result: PrepareResult
  adapter: ModelAdapter
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
  /** Redacted commitments that also go out as context (accountability memory). */
  memory?: string[]
  /** The workspace goal (redacted) that goes out with every request. */
  goal?: string | null
}) {
  const blocked = result.blocked
  const needsApproval = result.needsApproval
  const canSend = !blocked

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-edge-strong bg-panel shadow-2xl">
        <header className="flex items-center justify-between border-b border-edge px-5 py-3">
          <h2 className="text-sm font-semibold text-suit">Review before sending</h2>
          <button onClick={onCancel} className="text-faint hover:text-suit" aria-label="close">
            ×
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {blocked && (
            <div className="rounded-md border border-danger/50 bg-danger-dim p-3 text-sm text-danger">
              <strong>Blocked.</strong> The engine failed closed — nothing is sent.
              {result.reason && <div className="mt-1 font-mono text-xs opacity-80">{result.reason}</div>}
            </div>
          )}

          {needsApproval && (
            <div className="rounded-md border border-visor-edge bg-visor-dim p-3 text-sm text-visor">
              <strong>Needs your approval.</strong> Residual risk was detected after redaction.
              Review the warnings — sending requires an explicit go-ahead.
            </div>
          )}

          {!blocked && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">What the AI will see</h3>
                <span className="text-[11px] text-faint">{adapter.offline ? 'Offline echo — nothing leaves this computer' : adapter.label}</span>
              </div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-edge bg-void p-3 font-mono text-xs leading-relaxed text-suit">
                {withPlaceholders(result.redacted ?? '')}
              </pre>
            </div>
          )}

          {!blocked && (goal || memory.length > 0) && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">Also sent (already redacted)</h3>
              <ul className="max-h-32 space-y-1 overflow-auto rounded-md border border-edge bg-void p-2 font-mono text-xs text-moon">
                {goal && <li>Goal: {withPlaceholders(goal)}</li>}
                {memory.map((m, i) => (
                  <li key={i}>• {withPlaceholders(m)}</li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-faint">
                The goal keeps the AI on this workspace's purpose{memory.length > 0 ? ', and your open commitments let it hold you to them' : ''}. Plus
                Xcape's fixed instructions — no other text from your notes.
              </p>
            </div>
          )}

          {result.warnings.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-visor">
                Warnings ({result.warnings.length})
              </h3>
              <ul className="space-y-1">
                {result.warnings.map((w, i) => (
                  <li key={i} className="rounded border border-visor-edge/60 bg-visor-dim/50 px-2 py-1 text-xs text-visor">
                    {w.reason}: <span className="font-mono opacity-80">{w.snippet}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.detections.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">
                Hidden from the AI ({result.detections.length})
              </h3>
              <div className="overflow-hidden rounded-md border border-edge">
                <table className="w-full text-left text-xs">
                  <thead className="bg-raised text-[10px] uppercase tracking-wide text-faint">
                    <tr>
                      <th className="px-2 py-1 font-medium">Your value · stays here</th>
                      <th className="px-2 py-1 font-medium">The AI sees</th>
                      <th className="px-2 py-1 font-medium">Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.detections.map((d, i) => (
                      <tr key={i} className="border-t border-edge">
                        <td className="px-2 py-1 font-mono text-suit">{d.original}</td>
                        <td className="px-2 py-1 font-mono text-brand">{d.placeholder}</td>
                        <td className="px-2 py-1 text-faint">
                          {d.cls}
                          {d.source !== 'auto' && <span className="ml-1 text-[10px] uppercase">· your tag</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-edge px-5 py-3">
          <button
            onClick={onCancel}
            className="rounded-md border border-edge px-3 py-1.5 text-sm text-moon hover:bg-raised"
          >
            Cancel
          </button>
          {canSend && (
            <button
              onClick={onConfirm}
              disabled={busy}
              className={`rounded-md px-4 py-1.5 text-sm font-medium disabled:opacity-60 ${
                needsApproval
                  ? 'border border-visor-edge bg-visor-dim text-visor hover:bg-visor/10'
                  : 'bg-brand text-void hover:bg-brand/90'
              }`}
            >
              {busy ? 'Sending…' : needsApproval ? 'Approve & send' : 'Send redacted'}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
