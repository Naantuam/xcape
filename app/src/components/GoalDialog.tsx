import { useState } from 'react'
import { GOAL_EXAMPLES, MIN_GOAL } from '../lib/purpose.ts'
import type { Goal } from '../lib/purpose.ts'
import { Helmet } from './SpaceArt.tsx'
import { today, validDate } from '../lib/accountability.ts'

/**
 * "What are you working towards?" — asked once per workspace, before anything
 * else. The answer is the workspace's goal: sent (redacted) with every AI
 * request, and an optional deadline becomes the first commitment.
 */
export function GoalDialog({
  workspaceName,
  initial,
  onSave,
  onCancel,
}: {
  workspaceName: string
  initial?: Goal | null
  onSave: (goal: { text: string; due: string }) => void
  /** Only when editing an existing goal; the first time there's no way around it. */
  onCancel?: () => void
}) {
  const [text, setText] = useState(initial?.text ?? '')
  const [due, setDue] = useState(initial?.due ?? '')
  const editing = !!initial
  const trimmed = text.trim()
  const dueOk = !due || (validDate(due) && due >= today())
  const ok = trimmed.length >= MIN_GOAL && dueOk

  function submit() {
    if (ok) onSave({ text: trimmed, due })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-void/85 p-4 backdrop-blur-sm" onClick={onCancel}>
      <div className="my-auto w-full max-w-lg rounded-2xl border border-edge-strong bg-panel p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {!editing && <Helmet size={44} className="mb-3" />}
        <p className="text-xs uppercase tracking-wide text-faint">{workspaceName}</p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight text-suit">
          {editing ? 'Edit this workspace’s goal' : 'What are you working towards?'}
        </h2>
        <p className="mt-1 text-sm text-faint">
          {editing
            ? 'The AI uses this to keep every answer on track.'
            : 'One goal per workspace. The AI plans toward it, keeps you to it, and stays on it. Real names are hidden before anything is sent.'}
        </p>

        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
            if (e.key === 'Escape') onCancel?.()
          }}
          rows={2}
          maxLength={240}
          placeholder="e.g. Launch my client’s website by March"
          className="mt-4 w-full resize-none rounded-lg border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
        />

        {!editing && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GOAL_EXAMPLES.map((g) => (
              <button
                key={g}
                onClick={() => setText(g)}
                className="rounded-full border border-edge px-2.5 py-1 text-xs text-moon transition hover:border-brand-edge hover:text-brand"
              >
                {g}
              </button>
            ))}
          </div>
        )}

        <label className="mt-4 flex items-center gap-3 text-sm text-moon">
          <span>Deadline</span>
          <input
            type="date"
            value={due}
            min={today()}
            onChange={(e) => setDue(e.target.value)}
            className="rounded-md border border-edge bg-void px-2 py-1 text-sm text-suit [color-scheme:dark] focus:border-brand-edge focus:outline-none"
          />
          <span className="text-xs text-faint">{due ? 'becomes your first commitment' : 'optional'}</span>
        </label>
        {!dueOk && <p className="mt-1 text-xs text-danger">Pick today or a later date.</p>}

        <div className="mt-6 flex items-center justify-end gap-2">
          {onCancel && (
            <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-moon hover:text-suit">
              Cancel
            </button>
          )}
          <button
            onClick={submit}
            disabled={!ok}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-void hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {editing ? 'Save goal' : 'Start working'}
          </button>
        </div>
      </div>
    </div>
  )
}
