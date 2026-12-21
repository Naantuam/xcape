// What goes with a typed chat message, like an IDE's "current file" + chat
// history: the open note and the last few turns of this note's conversation.
// Everything here is RAW text; the caller redacts each piece through the same
// engine wall and shows it in the review screen before anything is sent.

import type { Turn } from './model.ts'

export const NOTE_MAX = 12_000 // characters of the open note sent as context
export const HISTORY_TURNS = 6 // most recent messages of this note's conversation
export const TURN_MAX = 2_000 // characters per earlier message

const cap = (t: string, max: number) => (t.length > max ? `${t.slice(0, max)}\n…(cut for length)` : t)

type Msg = { role: 'user' | 'assistant'; text: string; label?: string }

/**
 * The recent conversation, oldest first. Job-button turns are sent as their
 * short label (the full message held the whole note, which goes separately).
 * Notices from the app itself (errors, offline-echo text) are never sent.
 */
export function recentTurns(msgs: Msg[], turns = HISTORY_TURNS, max = TURN_MAX): Turn[] {
  return msgs
    // App notices are not AI replies: errors, and the offline echo's demo text.
    .filter((m) => !(m.role === 'assistant' && (m.text.startsWith('⚠️') || m.text.startsWith('**Offline echo**'))))
    .slice(-turns)
    .map((m) => ({ role: m.role, content: cap(m.role === 'user' && m.label ? `[${m.label}]` : m.text, max) }))
    .filter((t) => t.content.trim())
}

/** The open note's text as context (capped). Empty if the note is empty. */
export function noteText(content: string, max = NOTE_MAX): string {
  return content.trim() ? cap(content.trim(), max) : ''
}

/** System-prompt block for the open note (already redacted). */
export function notePrompt(name: string, redacted: string): string {
  return `\n\nTHE NOTE THE USER HAS OPEN — "${name}" (redacted like everything else; it is what "this" refers to):\n---\n${redacted}\n---`
}
