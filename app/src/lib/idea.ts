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

/**
 * Sent with the idea that starts a new workspace: the AI names the goal and
 * the note in its first reply, so neither has to be asked for separately.
 */
export const IDEA_START_INSTRUCTION =
  'This is the idea a new workspace starts from. Begin your reply with one line "Goal: " and the goal in one short sentence (what done looks like, no deadline unless I gave one). Then a "# " heading of at most 6 words that names the plan. Then a first step-by-step plan toward the goal, with the questions I need to answer to fill it in. The idea:'

/**
 * Split the AI's "Goal: …" line off its reply. The goal is null if there is no
 * such line, or it is empty, too long, or still holds a placeholder or a link.
 */
export function splitGoal(reply: string): { goal: string | null; rest: string } {
  const m = reply.match(/^[ \t]*(?:[*_]{1,2})?goal(?:[*_]{1,2})?\s*:(?:[*_]{1,2})?[ \t]*(.+?)[ \t]*$/im)
  if (!m || m.index === undefined) return { goal: null, rest: reply }
  const rest = (reply.slice(0, m.index) + reply.slice(m.index + m[0].length)).replace(/^\s*\n/, '').trim()
  const goal = m[1].replace(/[*_`]/g, '').trim()
  if (!goal || goal.length > 300 || /\{\{|https?:|www\./i.test(goal)) return { goal: null, rest }
  return { goal, rest }
}

/**
 * The first note from the AI's first reply: its title (the reply's heading,
 * else the provisional one) and a body with that title as the H1 and the
 * reply's plan below it.
 */
export function noteFromReply(provisional: string, rest: string): { title: string; body: string } {
  const title = titleFromReply(rest) ?? provisional
  const plan = rest.replace(/^\s*#{1,2}\s+.+\n?/, '').trim()
  return { title, body: `# ${title}\n\n${plan}\n` }
}
