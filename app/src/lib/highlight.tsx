import type { ReactNode } from 'react'

const PLACEHOLDER = /\{\{[A-Za-z0-9_]+\}\}/g

/**
 * Render text with every `{{TOKEN}}` shown as a chip. `resolved` marks tokens
 * that a rehydrate step restored (shown in brand green); unresolved tokens that
 * remain `{{...}}` are shown in muted mono — e.g. a foreign/guessed token that
 * scoped rehydration correctly refused to resolve.
 */
export function withPlaceholders(text: string, resolved = false): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(PLACEHOLDER)) {
    const start = m.index
    if (start > last) out.push(text.slice(last, start))
    out.push(
      <span
        key={`ph-${i++}`}
        className={
          resolved
            ? 'rounded bg-brand-dim px-1 font-mono text-[0.85em] text-brand'
            : 'rounded bg-raised px-1 font-mono text-[0.85em] text-faint ring-1 ring-edge'
        }
      >
        {m[0]}
      </span>,
    )
    last = start + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
