import { useState } from 'react'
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
  label = '',
  instruction = '',
  note = null,
  history = [],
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
  /** Set when a job button started this ("Plan this · whole note"). */
  label?: string
  /** Xcape's own instruction for that job — sent, but not the user's content. */
  instruction?: string
  /** The open note sent as context with a typed message (redacted). */
  note?: { name: string; text: string } | null
  /** Recent turns of this note's conversation (redacted), oldest first. */
  history?: { role: 'user' | 'assistant'; content: string }[]
}) {
  const [showAll, setShowAll] = useState(false)
  const blocked = result.blocked
  const full = result.redacted ?? ''
  // The user's part: the message minus Xcape's instruction. If the two can't be
  // told apart exactly, show the whole message — never hide part of what is sent.
  const split = !!instruction && full.startsWith(instruction)
  const yours = split ? full.slice(instruction.length).trim() : full
  // One row per hidden value (the same email in a link and its text counts once, ×2).
  const hidden = [...result.detections.reduce((m, d) => {
    const k = `${d.original}\u0000${d.placeholder}`
    const row = m.get(k)
    if (row) row.n++
    else m.set(k, { ...d, n: 1 })
    return m
  }, new Map<string, (typeof result.detections)[number] & { n: number }>()).values()]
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
                <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">{label || 'Your message'}</h3>
                <span className="text-[11px] text-faint">{adapter.offline ? 'Offline echo — nothing leaves this computer' : adapter.label}</span>
              </div>
              {yours ? (
                <div className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-edge bg-void p-3 text-sm leading-relaxed text-suit">
                  {withPlaceholders(yours)}
                </div>
              ) : (
                <div className="rounded-md border border-edge bg-void p-3 text-sm text-suit">
                  {goal ? <>The AI plans from your goal: {withPlaceholders(goal)}</> : 'No text from your notes.'}
                </div>
              )}
              <p className="mt-1 text-[11px] text-faint">
                {[
                  result.detections.length === 0 ? 'Nothing in it needed hiding.' : '',
                  (() => {
                    const also = [
                      note ? `the note “${note.name}”` : '',
                      history.length ? `the last ${history.length} message${history.length === 1 ? '' : 's'} of this chat` : '',
                      goal ? 'your goal' : '',
                      memory.length ? `${memory.length} open commitment${memory.length === 1 ? '' : 's'}` : '',
                    ].filter(Boolean)
                    if (!also.length) return ''
                    const list = also.length > 1 ? `${also.slice(0, -1).join(', ')} and ${also[also.length - 1]}` : also[0]
                    return `Also sent: ${list}, all redacted.`
                  })(),
                ]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            </div>
          )}

          {!blocked && (
            <div>
              <button onClick={() => setShowAll((v) => !v)} className="text-xs text-moon underline-offset-4 hover:text-suit hover:underline">
                {showAll ? '▾ Hide the full request' : '▸ Show everything that’s sent'}
              </button>
              {showAll && (
                <div className="mt-2 space-y-3 rounded-md border border-edge bg-void p-3 font-mono text-xs text-moon">
                  {split && (
                    <div>
                      <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">Xcape’s instruction for this job</div>
                      <div className="whitespace-pre-wrap">{instruction}</div>
                    </div>
                  )}
                  <div>
                    <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">The message, exactly as sent</div>
                    <div className="whitespace-pre-wrap">{withPlaceholders(full)}</div>
                  </div>
                  {note && (
                    <div>
                      <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">The open note “{note.name}” (what “this” refers to)</div>
                      <div className="max-h-40 overflow-auto whitespace-pre-wrap">{withPlaceholders(note.text)}</div>
                    </div>
                  )}
                  {history.length > 0 && (
                    <div>
                      <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">Earlier in this chat (so the AI can continue)</div>
                      <ul className="max-h-40 space-y-1 overflow-auto">
                        {history.map((t, i) => (
                          <li key={i} className="whitespace-pre-wrap">
                            <span className="font-sans text-faint">{t.role === 'user' ? 'You: ' : 'AI: '}</span>
                            {withPlaceholders(t.content.length > 400 ? `${t.content.slice(0, 400)}…` : t.content)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {goal && (
                    <div>
                      <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">Goal (keeps the AI on this workspace’s purpose)</div>
                      <div>{withPlaceholders(goal)}</div>
                    </div>
                  )}
                  {memory.length > 0 && (
                    <div>
                      <div className="mb-1 font-sans text-[11px] uppercase tracking-wide text-faint">Your open commitments (so it can hold you to them)</div>
                      <ul className="space-y-0.5">
                        {memory.map((m, i) => (
                          <li key={i}>• {withPlaceholders(m)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="font-sans text-[11px] text-faint">
                    Plus Xcape’s fixed rules (stay on the goal, keep placeholders as they are). No other text from your notes.
                  </p>
                </div>
              )}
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
                Hidden from the AI ({hidden.length})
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
                    {hidden.map((d, i) => (
                      <tr key={i} className="border-t border-edge">
                        <td className="px-2 py-1 font-mono text-suit">
                          {d.original}
                          {d.n > 1 && <span className="ml-1 font-sans text-[10px] text-faint">×{d.n}</span>}
                        </td>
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
