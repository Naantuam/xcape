// Accountability v1 — the memory that holds the user to what they said.
//
// Privacy shape (the hard constraint):
// - A commitment's text is stored and sent in REDACTED form only — real values
//   live in the encrypted map, never in this memory. Display rehydrates.
// - The memory is encrypted at rest with the vault master key (commitments.enc).
// - The model reports new / finished / dropped commitments in a fenced block at
//   the end of its reply. That block is untrusted model output: it is parsed
//   strictly, size-limited, and any commitment carrying a placeholder outside
//   the request's allowed set is rejected (no foreign secrets into memory).

export type Tone = 'gentle' | 'balanced' | 'relentless'

export type Commitment = {
  id: string
  /** Project key: top-level folder of the note, the note path at root, or '' for the whole workspace. */
  project: string
  /** Note the commitment was made in. */
  note: string
  /** Redacted text (placeholders, never real values). */
  text: string
  /** YYYY-MM-DD, or '' if no date was given. */
  due: string
  status: 'open' | 'done' | 'dropped'
  createdAt: string
  updatedAt: string
}

export type AccountabilityUpdate = { added: number; done: number; dropped: number }

// Any fenced commitments block, anywhere in the reply (models sometimes add a
// sign-off after it, or emit two). Global so every block is stripped from display.
const BLOCK_RE = /```xcape-commitments[^\S\n]*\n([\s\S]*?)```/g
// Links have no place in a commitment; a placeholder inside a URL is an exfil
// shape (the renderer never fills one in, but don't store it either).
const URL_RE = /(https?:\/\/|www\.|\]\(|[a-z][a-z0-9+.-]*:\/\/)/i
const PLACEHOLDER_RE = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** A real calendar date in YYYY-MM-DD (2026-13-99 and 2026-02-30 fail). */
export function validDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}
const MAX_NEW = 5
const MAX_TEXT = 240

/** Top-level folder for notes inside a folder; the note itself at the root. */
export function projectOf(notePath: string): string {
  const i = notePath.indexOf('/')
  return i === -1 ? notePath : notePath.slice(0, i)
}

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function isOverdue(c: Commitment, on = today()): boolean {
  return c.status === 'open' && !!c.due && c.due < on
}

/** Project key of commitments that belong to the whole workspace (e.g. its goal deadline). */
export const WORKSPACE_PROJECT = ''

export function openFor(all: Commitment[], project: string): Commitment[] {
  return all
    .filter((c) => (c.project === project || c.project === WORKSPACE_PROJECT) && c.status === 'open')
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
}

export function placeholdersIn(text: string): string[] {
  return (text.match(PLACEHOLDER_RE) ?? []).map((p) => p.replace(/\s+/g, ''))
}

const TONES: Record<Tone, string> = {
  gentle: 'Gentle: warm and encouraging, but still name every missed commitment plainly. One question at a time.',
  balanced: 'Balanced: direct and respectful. Name missed commitments, ask what blocked them, and ask for the next concrete step with a date.',
  relentless:
    'Relentless: blunt, no softening. Lead with any overdue commitment, refuse vague answers, and insist on a specific owner, deliverable and date before moving on.',
}

/**
 * System-prompt section appended to the structuring prompt. `open` is already
 * redacted; ids let the model report status changes without restating text.
 */
export function accountabilityPrompt(open: Commitment[], tone: Tone, on = today()): string {
  const list = open.length
    ? open
        .map((c) => `- [${c.id}] ${c.text}${c.due ? ` (due ${c.due}${isOverdue(c, on) ? ', OVERDUE' : ''})` : ' (no date)'}`)
        .join('\n')
    : '(none yet)'
  return `

ACCOUNTABILITY — you are also the user's accountability partner, not a cheerleader.
Today is ${on}. The user's OPEN COMMITMENTS for this project (redacted, placeholders verbatim):
${list}

How to behave:
- If a commitment is OVERDUE, or the user's message touches one, address it first and by name: did it happen? If not, what blocked it, and what is the next concrete step and date?
- Push back on weak plans: no owner, no date, no measurable outcome, or too much at once. Never flatter, never agree just to be agreeable. Keep it brief.
- Tone — ${TONES[tone]}
- If the user is checking in on progress, reply conversationally and briefly; produce structured docs and a diagram only when they are asking you to structure, plan or document something.

At the very END of every reply, output exactly one fenced block, nothing after it:
\`\`\`xcape-commitments
{"new":[{"text":"short imperative, placeholders verbatim","due":"YYYY-MM-DD or empty"}],"done":["id"],"dropped":["id"]}
\`\`\`
- "new": ONLY explicit commitments the user made in THIS message ("I will…", "by Friday I'll…"). Never invent or infer them. Resolve relative dates against today.
- "done": ids above the user says are finished. "dropped": ids the user explicitly abandons.
- Use empty arrays when nothing applies. The block is read by software and hidden from the user — do not mention it.`
}

type RawBlock = { new?: unknown; done?: unknown; dropped?: unknown }

export type ParsedReply = {
  /** Reply with the fenced block removed (still redacted). */
  body: string
  added: { text: string; due: string }[]
  done: string[]
  dropped: string[]
  /** True if a block was present but malformed or partly rejected. */
  rejected: boolean
}

/**
 * Strictly parse the model's commitments block. `allow` is the set of
 * placeholders this request may reference; `openIds` the ids it was shown.
 */
export function parseReply(reply: string, allow: Set<string>, openIds: Set<string>): ParsedReply {
  const blocks = [...reply.matchAll(BLOCK_RE)]
  if (!blocks.length) return { body: reply, added: [], done: [], dropped: [], rejected: false }
  // Strip every block from what the user sees; keep any text around them.
  const body = reply.replace(BLOCK_RE, '').replace(/\n{3,}/g, '\n\n').trim()
  // The last block is authoritative (a model correcting itself writes it last).
  let rejected = blocks.length > 1
  let raw: RawBlock
  try {
    raw = JSON.parse(blocks[blocks.length - 1][1]) as RawBlock
  } catch {
    return { body, added: [], done: [], dropped: [], rejected: true }
  }
  const added: { text: string; due: string }[] = []
  for (const item of Array.isArray(raw.new) ? raw.new.slice(0, MAX_NEW) : []) {
    const text = typeof item?.text === 'string' ? item.text.trim() : ''
    const rawDue = typeof item?.due === 'string' ? item.due.trim() : ''
    const due = validDate(rawDue) ? rawDue : ''
    if (rawDue && !due) rejected = true // keep the commitment, flag the bad date
    const foreign = placeholdersIn(text).some((p) => !allow.has(p))
    if (!text || text.length > MAX_TEXT || foreign || URL_RE.test(text)) {
      rejected = true
      continue
    }
    added.push({ text, due })
  }
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && openIds.has(x)) : [])
  return { body, added, done: ids(raw.done), dropped: ids(raw.dropped), rejected }
}

/** Apply a parsed update to the memory. Returns the new list + a summary. */
export function applyUpdate(
  all: Commitment[],
  parsed: ParsedReply,
  ctx: { project: string; note: string },
): { next: Commitment[]; summary: AccountabilityUpdate } {
  const now = new Date().toISOString()
  const next = all.map((c) =>
    parsed.done.includes(c.id)
      ? { ...c, status: 'done' as const, updatedAt: now }
      : parsed.dropped.includes(c.id)
        ? { ...c, status: 'dropped' as const, updatedAt: now }
        : c,
  )
  for (const a of parsed.added) {
    next.push({
      id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      project: ctx.project,
      note: ctx.note,
      text: a.text,
      due: a.due,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    })
  }
  return { next, summary: { added: parsed.added.length, done: parsed.done.length, dropped: parsed.dropped.length } }
}

/** Keep commitments attached to notes/projects across a rename. */
export function moveCommitments(all: Commitment[], from: string, to: string, isFolder: boolean): Commitment[] {
  const hit = (k: string) => k === from || (isFolder && k.startsWith(from + '/'))
  const swap = (k: string) => (hit(k) ? to + k.slice(from.length) : k)
  return all.map((c) => ({ ...c, note: swap(c.note), project: swap(c.project) }))
}

/** Forget commitments whose project was deleted. */
export function dropCommitments(all: Commitment[], path: string, isFolder: boolean): Commitment[] {
  return all.filter((c) => !(c.project === path || (isFolder && c.project.startsWith(path + '/'))))
}
