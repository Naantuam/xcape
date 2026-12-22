// Idea-first start (req #14) as a centered overlay over the whole app.
// One sentence in → a note opens in the editor, the AI pane opens beside it,
// and the idea goes to the AI (through the review gate, as always). The AI's
// first reply names the note; the user can rename it any time.

import { useEffect, useRef, useState } from 'react'
import { Helmet, SpaceBackdrop } from './SpaceArt.tsx'

export function IdeaOverlay({
  onStart,
  onBlank,
  onClose,
}: {
  onStart: (idea: string) => void
  onBlank: () => void
  onClose: () => void
}) {
  const [idea, setIdea] = useState('')
  const ideaRef = useRef<HTMLTextAreaElement>(null)

  // Focus the idea box once; keep Esc wired to the latest onClose without refocusing.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  useEffect(() => {
    ideaRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const canStart = idea.trim().length > 0
  const start = () => {
    if (canStart) onStart(idea.trim())
  }

  return (
    // Full-screen: the whole window becomes deep space, the form floats in it.
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#03050a] text-suit">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(900px 520px at 50% 38%, rgba(91,140,240,0.10), transparent 65%), radial-gradient(700px 400px at 85% 105%, rgba(91,140,240,0.06), transparent 60%)',
        }}
      />
      <SpaceBackdrop />

      <button
        onClick={onClose}
        title="Close (Esc)"
        aria-label="Close"
        className="absolute right-5 top-5 rounded-lg p-2 text-suit transition hover:bg-white/10"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>

      <div className="relative my-auto w-full max-w-2xl px-8 py-6">
        <div className="flex flex-col items-center text-center">
          <div className="xc-float mb-10 [@media(max-height:640px)]:mb-4">
            <Helmet size={96} className="drop-shadow-[0_8px_32px_rgba(91,140,240,0.35)]" />
          </div>
          <h2 className="text-4xl font-bold tracking-tight">What’s the idea?</h2>
        </div>

        {/* Underline only — no box. */}
        <textarea
          ref={ideaRef}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              start()
            }
          }}
          rows={2}
          placeholder="e.g. A booking page so clients can pick a meeting slot"
          className="mt-14 w-full resize-none border-0 border-b-2 border-white/40 bg-transparent px-1 py-3 text-xl font-medium text-suit transition-colors placeholder:font-normal placeholder:text-faint focus:border-brand focus:outline-none"
        />

        <div className="mt-10 flex items-center justify-between">
          <button onClick={onBlank} className="text-sm font-medium text-suit underline-offset-4 hover:underline">
            or start a blank note
          </button>
          <button
            onClick={start}
            disabled={!canStart}
            className="rounded-lg bg-brand px-7 py-2.5 text-base font-semibold text-suit transition hover:bg-brand/90 disabled:opacity-40"
          >
            Start
          </button>
        </div>
      </div>
    </div>
  )
}
