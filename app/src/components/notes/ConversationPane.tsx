import { useEffect, useRef } from 'react'
import type { ReplyIssue } from '@engine'

export type ChatMessage = {
  id: number
  role: 'user' | 'assistant'
  text: string
  issues?: ReplyIssue[]
  /** What this reply changed in the accountability memory. */
  memo?: { added: number; done: number; dropped: number; ignored: boolean }
}

export type CheckInItem = { id: string; text: string; due: string; overdue: boolean; since: string }

function Memo({ memo }: { memo: NonNullable<ChatMessage['memo']> }) {
  const parts = [
    memo.added && `📌 saved ${memo.added} commitment${memo.added > 1 ? 's' : ''}`,
    memo.done && `✓ ${memo.done} done`,
    memo.dropped && `✕ ${memo.dropped} dropped`,
    memo.ignored && 'some commitment data was ignored (unsafe or malformed)',
  ].filter(Boolean)
  if (!parts.length) return null
  return <div className="mt-1 text-[11px] text-brand">{parts.join(' · ')}</div>
}

function CheckIn({
  items,
  onMark,
  onNotYet,
}: {
  items: CheckInItem[]
  onMark: (id: string, status: 'done' | 'dropped') => void
  onNotYet: (item: CheckInItem) => void
}) {
  const overdue = items.filter((i) => i.overdue).length
  return (
    <div className="rounded-lg border border-visor-edge bg-visor-dim/40 px-3 py-2">
      <div className="text-xs font-semibold text-visor">
        Check-in · {items.length} open commitment{items.length > 1 ? 's' : ''}
        {overdue ? ` · ${overdue} overdue` : ''}
      </div>
      <ul className="mt-1 space-y-2">
        {items.map((c) => (
          <li key={c.id} className="text-sm text-suit">
            <div>
              {c.overdue ? 'You said you would' : 'You committed to'}: <span className="font-medium">{c.text}</span>
              <span className={`ml-1 text-xs ${c.overdue ? 'text-danger' : 'text-faint'}`}>
                {c.due ? `— due ${c.due}${c.overdue ? ' (overdue)' : ''}` : '— no date'} · since {c.since}
              </span>
            </div>
            <div className="mt-1 flex gap-1">
              <button onClick={() => onMark(c.id, 'done')} className="rounded border border-brand-edge px-2 py-0.5 text-xs text-brand hover:bg-brand-dim">
                ✓ Done
              </button>
              <button onClick={() => onNotYet(c)} className="rounded border border-edge px-2 py-0.5 text-xs text-moon hover:text-suit">
                Not yet — tell the AI
              </button>
              <button onClick={() => onMark(c.id, 'dropped')} className="rounded border border-edge px-2 py-0.5 text-xs text-faint hover:text-danger">
                ✕ Drop
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Issues({ issues }: { issues: ReplyIssue[] }) {
  if (!issues.length) return null
  const serious = issues.some((i) => i.kind === 'leak' || i.kind === 'exfil')
  return (
    <div
      className={`mt-2 rounded border px-2 py-1 text-xs ${
        serious ? 'border-danger/50 bg-danger-dim text-danger' : 'border-visor-edge bg-visor-dim text-visor'
      }`}
    >
      <div className="font-medium">reply check — {issues.length} issue(s)</div>
      <ul className="mt-0.5 space-y-0.5">
        {issues.map((i, n) => (
          <li key={n}>
            <span className="font-mono">{i.kind}</span> <span className="opacity-80">{i.token}</span> — {i.detail}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ConversationPane({
  messages,
  draft,
  onDraft,
  onSend,
  onInsert,
  busy,
  disabled,
  providers,
  activeProvider,
  onProvider,
  online,
  checkIn = [],
  onMark,
  onNotYet,
}: {
  messages: ChatMessage[]
  draft: string
  onDraft: (v: string) => void
  onSend: () => void
  onInsert: (text: string) => void
  busy: boolean
  disabled: boolean
  providers: { id: string; label: string }[]
  activeProvider: string
  onProvider: (id: string) => void
  online: boolean
  checkIn?: CheckInItem[]
  onMark: (id: string, status: 'done' | 'dropped') => void
  onNotYet: (item: CheckInItem) => void
}) {
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busy])

  return (
    <section className="flex h-full min-h-0 flex-col bg-void">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-edge px-4 py-2">
        <span className="shrink-0 text-sm font-medium text-suit">AI conversation</span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${online ? 'bg-visor' : 'bg-brand'}`}
            title={online ? 'Online — redacted text is sent to your model' : 'Offline — nothing leaves this machine'}
          />
          <select
            value={activeProvider}
            onChange={(e) => onProvider(e.target.value)}
            className="min-w-0 truncate rounded-md border border-edge bg-panel px-2 py-1 text-xs text-moon focus:border-brand-edge focus:outline-none"
            title="Choose the model"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {!disabled && checkIn.length > 0 && <CheckIn items={checkIn} onMark={onMark} onNotYet={onNotYet} />}
        {disabled ? (
          <p className="text-sm text-faint">Open a note to start a conversation.</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-faint">
            Ask the AI to structure, plan, or diagram. Everything you send is <span className="text-brand">redacted first</span> — you
            approve the redacted text before it leaves.
            {providers.length <= 1 && (
              <span className="mt-2 block text-xs">
                You're on the <span className="text-moon">offline echo</span> — nothing leaves this machine. To use a real model, add your
                OpenRouter key in <span className="text-moon">Privacy → AI model</span>.
              </span>
            )}
          </p>
        ) : null}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="ml-6 rounded-lg border border-edge bg-raised px-3 py-2 text-sm text-suit">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="mr-6">
              <div className="whitespace-pre-wrap rounded-lg border border-edge bg-panel px-3 py-2 text-sm text-moon">{m.text}</div>
              {m.issues && <Issues issues={m.issues} />}
              {m.memo && <Memo memo={m.memo} />}
              <button
                onClick={() => onInsert(m.text)}
                className="mt-1 rounded border border-edge px-2 py-0.5 text-xs text-faint transition hover:border-brand-edge hover:text-brand"
              >
                ↧ Insert into note
              </button>
            </div>
          ),
        )}
        {busy && <div className="mr-6 text-xs text-faint">…thinking</div>}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-edge p-3">
        <div className="flex items-end gap-2 rounded-xl border border-edge bg-panel px-3 py-2">
          <button disabled title="Attach a file — coming with the media phase" className="shrink-0 cursor-not-allowed text-faint opacity-50">
            📎
          </button>
          <textarea
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (!busy && !disabled && draft.trim()) onSend()
              }
            }}
            disabled={disabled || busy}
            rows={2}
            placeholder={disabled ? 'Open a note first' : 'Ask the AI…  (you approve the redacted text before it sends)'}
            className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent text-sm text-suit placeholder:text-faint focus:outline-none disabled:opacity-60"
          />
          <button disabled title="Voice — coming with the media phase" className="shrink-0 cursor-not-allowed text-faint opacity-50">
            🎤
          </button>
          <button
            onClick={onSend}
            disabled={disabled || busy || !draft.trim()}
            className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-40"
          >
            Send
          </button>
        </div>
        <p className="mt-1 px-1 text-[11px] text-faint">The redacted preview is the only way text reaches the model.</p>
      </div>
    </section>
  )
}
