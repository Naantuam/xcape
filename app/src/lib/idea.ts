// Idea-first start (req #14): turn the user's idea into a note title.

// Words a title can sensibly stop before ("A booking page | so clients can…").
const BREAK_WORDS = new Set(['so', 'that', 'which', 'because', 'to', 'for', 'with', 'where', 'when', 'by', 'and', 'but', 'while', 'using', 'via'])
const MAX_WORDS = 8

/**
 * A note title from the idea, safe as a file name: the whole idea when it is
 * short, otherwise its first clause, cut at a natural break, never mid-phrase
 * after a dangling word. The AI's first reply renames it anyway.
 */
export function titleFromIdea(idea: string): string {
  // First clause: stop at sentence/clause punctuation.
  // eslint-disable-next-line no-control-regex
  const clause = idea.split(/[.!?;:\n—–]|,\s/)[0].replace(/[\\/:*?"<>|#\u0000-\u001f]/g, ' ')
  const words = clause.split(/\s+/).filter(Boolean)
  let cut = words
  if (words.length > MAX_WORDS) {
    // Latest natural break within the limit, keeping at least 3 words.
    let at = -1
    for (let i = Math.min(MAX_WORDS, words.length - 1); i >= 3; i--) if (BREAK_WORDS.has(words[i].toLowerCase())) { at = i; break }
    cut = words.slice(0, at > 0 ? at : MAX_WORDS)
    // Never end on a dangling small word.
    while (cut.length > 3 && BREAK_WORDS.has(cut[cut.length - 1].toLowerCase())) cut = cut.slice(0, -1)
  }
  const t = cut.join(' ').replace(/^\.+/, '')
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

/**
 * The note title the AI chose: the first Markdown heading of its first reply,
 * cleaned to a safe file name. Null if there's no usable heading, or it still
 * holds a placeholder or a link (those never become a file name).
 */
export function titleFromReply(reply: string): string | null {
  const m = reply.match(/^#{1,2}\s+(.+?)\s*#*\s*$/m)
  if (!m) return null
  const raw = m[1].replace(/[*_`~[\]()]/g, '').trim()
  if (!raw || /\{\{|https?:|www\./i.test(raw)) return null
  // eslint-disable-next-line no-control-regex
  const words = raw.replace(/[\\/:*?"<>|#\u0000-\u001f]/g, ' ').split(/\s+/).filter(Boolean)
  const t = words.slice(0, 8).join(' ').replace(/^\.+/, '').replace(/[.\s]+$/, '')
  return t || null
}
