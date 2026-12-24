// The workspace goal in the note bar, edited in place: click it and type.
// Enter or clicking away saves, Esc cancels. The deadline isn't edited here;
// it is a commitment, so it moves in the calendar (or by asking the AI).
import { useRef, useState } from 'react'

export function GoalInline({ text, due, onSave }: { text: string; due: string; onSave: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null) // null = not editing
  const cancelled = useRef(false)

  function finish() {
    const next = (draft ?? '').trim()
    setDraft(null)
    if (cancelled.current) {
      cancelled.current = false
      return
    }
    if (next && next !== text) onSave(next)
  }

  if (draft !== null) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            cancelled.current = true
            e.currentTarget.blur()
          }
        }}
        maxLength={300}
        aria-label="Workspace goal"
        className="min-w-[3rem] flex-1 border-b border-brand-edge bg-transparent py-0.5 text-sm font-semibold text-white caret-brand outline-none"
      />
    )
  }

  return (
    <button
      onClick={() => setDraft(text)}
      title={`Goal: ${text}${due ? ` (by ${due})` : ''}. The AI keeps every answer on it. Click to edit.`}
      aria-label={`Goal: ${text}. Edit`}
      className="group flex min-w-[3rem] flex-1 items-center text-left text-sm font-semibold text-white"
    >
      <span className="truncate">
        {text}
        {due && <span className="font-normal text-faint"> · by {due}</span>}
      </span>
      {/* Editable hint: a blinking blue caret, only while hovered or focused. */}
      <span
        aria-hidden="true"
        className="xc-caret ml-0.5 hidden h-4 w-0.5 shrink-0 rounded-full bg-brand shadow-[0_0_0.375rem_rgba(91,140,240,0.9)] group-hover:block group-focus-visible:block"
      />
    </button>
  )
}
