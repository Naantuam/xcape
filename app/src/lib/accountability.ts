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
  /** HH:MM (24 h, local time), or '' / missing for "some time that day". */
  time?: string
  /**
   * False while a date the AI worked out ("by Friday") waits for the user to
   * confirm or change it (req #15). Missing = set by the user = confirmed.
   */
  confirmed?: boolean
  status: 'open' | 'done' | 'dropped'
  createdAt: string
  updatedAt: string
}

export type AccountabilityUpdate = { added: number; done: number; dropped: number }

// Any fenced commitments block, anywhere in the reply. Tolerant of what models
// actually write: a sign-off after it, two blocks, ``` or ~~~ fences, any case,
// JSON on the fence line, and a missing closing fence (reply cut off at the
// token limit). Global so every block is stripped from display — raw JSON must
// never reach the user. Only the xcape-commitments tag counts: a plain ```json
// fence is the user's content, never memory.
const BLOCK_RE = /(`{3,}|~{3,})[^\S\n]*xcape-commitments\b([\s\S]*?)(?:\1|$)/gi
// Links have no place in a commitment; a placeholder inside a URL is an exfil
// shape (the renderer never fills one in, but don't store it either).
const URL_RE = /(https?:\/\/|www\.|\]\(|[a-z][a-z0-9+.-]*:\/\/)/i
const PLACEHOLDER_RE = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** A real 24-hour time, HH:MM (24:00 and 9:5 fail). */
export function validTime(v: string): boolean {
  return TIME_RE.test(v)
}

/** When a commitment's reminder is due (local time): its time, else 09:00 that day. */
export const DEFAULT_REMIND_TIME = '09:00'
export function remindAt(c: Pick<Commitment, 'due' | 'time'>): number | null {
  if (!c.due || !validDate(c.due)) return null
  const [y, m, d] = c.due.split('-').map(Number)
  const [hh, mm] = (c.time && validTime(c.time) ? c.time : DEFAULT_REMIND_TIME).split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm).getTime()
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Fri 25 Dec 2026" (+ ", 15:00"); '' without a date. */
export function formatDue(due: string, time?: string): string {
  if (!due || !validDate(due)) return ''
  const [y, m, d] = due.split('-').map(Number)
  // Built by hand: toLocaleDateString differs between runtimes ("Fri, 25 Dec" vs "Fri 25 Dec").
  const day = `${WEEKDAY_SHORT[new Date(y, m - 1, d).getDay()]} ${d} ${MONTH_SHORT[m - 1]} ${y}`
  return time && validTime(time) ? `${day}, ${time}` : day
}

/** YYYY-MM-DD for a local Date. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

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
  return isoDay(new Date())
}

export function isOverdue(c: Commitment, on = today(), now = new Date()): boolean {
  if (c.status !== 'open' || !c.due) return false
  if (c.due < on) return true
  // Due today at a time that has passed (only when `on` really is today).
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return c.due === on && on === isoDay(now) && !!c.time && validTime(c.time) && c.time <= hm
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
        .map((c) => `- [${c.id}] ${c.text}${c.due ? ` (due ${c.due}${c.time ? ` ${c.time}` : ''}${isOverdue(c, on) ? ', OVERDUE' : ''})` : ' (no date)'}`)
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
{"new":[{"text":"short imperative, placeholders verbatim","due":"YYYY-MM-DD or empty","time":"HH:MM 24h or empty"}],"done":["id"],"dropped":["id"]}
\`\`\`
- "new": ONLY explicit commitments the user made in THIS message ("I will…", "by Friday I'll…"). Never invent or infer them. Resolve relative dates against today. "time" only if the user named one ("at 3pm" → "15:00"); otherwise empty.
- "done": ids above the user says are finished. "dropped": ids the user explicitly abandons.
- Use empty arrays when nothing applies. The block is read by software and hidden from the user — do not mention it.`
}

type RawBlock = { new?: unknown; done?: unknown; dropped?: unknown }

export type ParsedReply = {
  /** Reply with the fenced block removed (still redacted). */
  body: string
  added: { text: string; due: string; time?: string }[]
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
  // Every block counts: losing a commitment the user made is the failure this
  // feature exists to prevent. Same text twice → one commitment (later date wins).
  let rejected = false
  const byText = new Map<string, { text: string; due: string; time?: string }>()
  const done = new Set<string>()
  const dropped = new Set<string>()
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && openIds.has(x)) : [])
  for (const b of blocks) {
    const raw = parseBlock(b[2])
    if (!raw) {
      rejected = true
      continue
    }
    for (const item of Array.isArray(raw.new) ? raw.new : []) {
      const text = typeof item?.text === 'string' ? item.text.trim() : ''
      const rawDue = typeof item?.due === 'string' ? item.due.trim() : ''
      const due = validDate(rawDue) ? rawDue : ''
      if (rawDue && !due) rejected = true // keep the commitment, flag the bad date
      const rawTime = typeof item?.time === 'string' ? item.time.trim() : ''
      const time = due && validTime(rawTime) ? rawTime : '' // a time needs a day
      if (rawTime && !validTime(rawTime)) rejected = true
      const foreign = placeholdersIn(text).some((p) => !allow.has(p))
      if (!text || text.length > MAX_TEXT || foreign || URL_RE.test(text)) {
        rejected = true
        continue
      }
      const k = text.toLowerCase().replace(/\s+/g, ' ')
      const prev = byText.get(k)
      // `time` only when there is one (keeps the stored shape minimal).
      const when = due ? { due, ...(time ? { time } : {}) } : { due: prev?.due ?? '', ...(prev?.time ? { time: prev.time } : {}) }
      byText.set(k, { text, ...when })
    }
    ids(raw.done).forEach((id) => done.add(id))
    ids(raw.dropped).forEach((id) => dropped.add(id))
  }
  const all = [...byText.values()]
  if (all.length > MAX_NEW) rejected = true
  return { body, added: all.slice(0, MAX_NEW), done: [...done], dropped: [...dropped], rejected }
}

/** JSON of one block, forgiving trailing commas. Null if it isn't an object. */
function parseBlock(src: string): RawBlock | null {
  const t = src.trim()
  for (const candidate of [t, t.replace(/,(\s*[\]}])/g, '$1')]) {
    try {
      const v: unknown = JSON.parse(candidate)
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as RawBlock
    } catch {
      /* try the next form */
    }
  }
  return null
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
      ...(a.time ? { time: a.time } : {}),
      // A date the AI worked out waits for the user's OK (req #15).
      confirmed: !a.due,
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

/** Change (or clear) a commitment's date and time; the user did it, so it counts as confirmed. */
export function reschedule(all: Commitment[], id: string, due: string, time: string): Commitment[] {
  if (due && !validDate(due)) throw new Error('Not a real date')
  if (time && (!due || !validTime(time))) throw new Error('Not a real time')
  const now = new Date().toISOString()
  return all.map((c) => (c.id === id ? { ...c, due, time, confirmed: true, updatedAt: now } : c))
}

/** The user confirmed the date the AI worked out. */
export function confirmDue(all: Commitment[], id: string): Commitment[] {
  const now = new Date().toISOString()
  return all.map((c) => (c.id === id ? { ...c, confirmed: true, updatedAt: now } : c))
}

/** A commitment the user typed themselves (text already redacted). */
export function newCommitment(text: string, due: string, time: string, ctx: { project: string; note: string }): Commitment {
  if (due && !validDate(due)) throw new Error('Not a real date')
  if (time && (!due || !validTime(time))) throw new Error('Not a real time')
  const now = new Date().toISOString()
  return {
    id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    project: ctx.project,
    note: ctx.note,
    text: text.trim().slice(0, MAX_TEXT),
    due,
    time,
    confirmed: true,
    status: 'open',
    createdAt: now,
    updatedAt: now,
  }
}
