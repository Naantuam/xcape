// Capture & find (req #3) — pure functions, no I/O, no AI.
//
// Dumped input should land in the right note without manual routing. Filing is
// suggested LOCALLY by word overlap with each note's title and text: nothing
// is sent anywhere to decide where a capture goes. The user confirms the
// destination (one click; the best match is preselected).

export type NoteText = { path: string; content: string }

export const INBOX = 'Inbox.md'

const STOP = new Set(
  (
    'about after again also because been before being between both could does doing down during each from further have having here into itself just more most must need only other over same should some such than that their them then there these they this those through under until very what when where which while will with would your yours ' +
    'note notes plan todo the and for are but not you all any can had her was one our out has him his how its may new now see way who did get let put say she too use'
  ).split(' '),
)

/** Meaningful lowercase words (4+ letters, not stop words), deduplicated. */
export function keywords(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []) if (!STOP.has(w)) out.add(w)
  return out
}

const title = (path: string) => path.replace(/\.md$/, '').split('/').pop() ?? path

/**
 * Notes this capture most likely belongs to, best first (max 3). A word in the
 * note's title counts 3, in its text 1. Notes under exports/ are skipped.
 */
export function suggestDestinations(capture: string, notes: NoteText[]): string[] {
  const words = keywords(capture)
  if (!words.size) return []
  const scored = notes
    .filter((n) => !n.path.startsWith('exports/') && n.path !== INBOX)
    .map((n) => {
      const t = keywords(title(n.path))
      const c = keywords(n.content)
      let score = 0
      for (const w of words) score += (t.has(w) ? 3 : 0) + (c.has(w) ? 1 : 0)
      return { path: n.path, score }
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
  return scored.slice(0, 3).map((x) => x.path)
}

/** Append a capture under a dated heading at the end of a note. */
export function appendCapture(content: string, capture: string, stamp: string): string {
  const base = content.replace(/\s*$/, '')
  return `${base ? base + '\n\n' : ''}### Captured ${stamp}\n\n${capture.trim()}\n`
}

export type SearchHit = { path: string; snippet: string }

/** Case-insensitive search over note titles and text, with a short snippet. */
export function searchNotes(query: string, notes: NoteText[], limit = 50): SearchHit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const hits: (SearchHit & { rank: number })[] = []
  for (const n of notes) {
    const inTitle = title(n.path).toLowerCase().includes(q)
    const i = n.content.toLowerCase().indexOf(q)
    if (!inTitle && i === -1) continue
    let snippet = ''
    if (i !== -1) {
      const start = Math.max(0, i - 30)
      snippet =
        (start > 0 ? '…' : '') +
        n.content.slice(start, i + q.length + 50).replace(/\s+/g, ' ').trim() +
        (i + q.length + 50 < n.content.length ? '…' : '')
    }
    hits.push({ path: n.path, snippet, rank: inTitle ? 0 : 1 })
  }
  return hits
    .sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map(({ path, snippet }) => ({ path, snippet }))
}
