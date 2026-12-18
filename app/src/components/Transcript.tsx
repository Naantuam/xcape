import type { Detection, ReplyIssue } from '@engine'
import { withPlaceholders } from '../lib/highlight.tsx'

export type Turn = {
  id: number
  adapter: string
  sentRedacted: string
  detections: Detection[]
  replyRehydrated: string
  issues: ReplyIssue[]
}

export function Transcript({ turns }: { turns: Turn[] }) {
  if (turns.length === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-edge bg-panel/50 p-8 text-center">
        <p className="max-w-xs text-sm text-faint">
          Nothing sent yet. Compose on the left, review the redacted preview, and the reply lands
          here — restored only for tokens from that request.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {turns.map((t) => (
        <div key={t.id} className="rounded-lg border border-edge bg-panel p-4">
          <div className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-wide text-faint">
            <span className="rounded bg-raised px-1.5 py-0.5 text-earth">sent → {t.adapter}</span>
            <span>{t.detections.length} redacted</span>
          </div>
          <pre className="mb-3 whitespace-pre-wrap rounded-md border border-edge bg-void p-3 font-mono text-xs leading-relaxed text-moon">
            {withPlaceholders(t.sentRedacted)}
          </pre>

          {t.issues.length > 0 && (
            <div className="mb-3">
              <div className="mb-1 text-[10px] uppercase tracking-wide text-visor">
                reply check — {t.issues.length} issue{t.issues.length > 1 ? 's' : ''}
              </div>
              <ul className="space-y-1">
                {t.issues.map((iss, i) => {
                  const danger = iss.kind === 'leak'
                  return (
                    <li
                      key={i}
                      className={`rounded border px-2 py-1 text-xs ${
                        danger
                          ? 'border-danger/50 bg-danger-dim text-danger'
                          : 'border-visor-edge/60 bg-visor-dim/50 text-visor'
                      }`}
                    >
                      <span className="font-semibold uppercase">{iss.kind}</span>{' '}
                      <span className="font-mono opacity-90">{iss.token}</span>
                      <span className="opacity-80"> — {iss.detail}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          <div className="mb-1 text-[10px] uppercase tracking-wide text-brand">reply — rehydrated for you</div>
          <div className="whitespace-pre-wrap rounded-md border border-brand-edge/40 bg-brand-dim/30 p-3 text-sm leading-relaxed text-suit">
            {withPlaceholders(t.replyRehydrated, true)}
          </div>
        </div>
      ))}
    </div>
  )
}
