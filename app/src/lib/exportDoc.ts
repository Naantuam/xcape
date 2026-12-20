// Export helpers (Demo polish). Pure functions — no I/O — so they're testable.
//
// Two versions of a note can leave the app:
// - "original": exactly what's on disk (real values). For the user's own use.
// - "share-safe": run through the same redaction engine as the AI path, then
//   placeholders are turned into readable labels («CLIENT 1»). Nothing in the
//   share-safe copy can be rehydrated — it carries no map and no secrets.
// No identity is added by default: the footer is date-only. Name / company /
// recipient appear ONLY when the user ticks them for that share (req #11).

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*?)_(\d+)_[A-Za-z0-9]+\s*\}\}/g

/** {{CLIENT_1_a3f9}} → «CLIENT 1»; {{API_KEY_2_bb01}} → «API KEY 2». */
export function labelPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER, (_m, type: string, n: string) => `«${type.replace(/_/g, ' ').toUpperCase()} ${n}»`)
}

/** Count distinct placeholders (= distinct hidden values) in redacted text. */
export function countHidden(redacted: string): number {
  return new Set(redacted.match(PLACEHOLDER) ?? []).size
}

/** exports/<note name> (share-safe) 2026-12-18.md — never overwrites the source. */
export function exportPath(notePath: string, safe: boolean, date: string): string {
  const base = notePath.replace(/\.md$/, '').split('/').pop() || 'note'
  return `exports/${base} (${safe ? 'share-safe' : 'copy'}) ${date}.md`
}

/** Saved once (encrypted with the workspace), used only when ticked per share. */
export type Identity = { name: string; company: string }

/** What this one share is signed with. Everything defaults to off. */
export type Signature = { name: boolean; company: boolean; recipient: string }

export const NO_SIGNATURE: Signature = { name: false, company: false, recipient: '' }

/** "by Jane Doe, Acme · for Bank X", or '' when nothing is ticked. */
export function identityLine(id: Identity, sig: Signature): string {
  const by = [sig.name && id.name.trim(), sig.company && id.company.trim()].filter(Boolean).join(', ')
  const parts = [by && `by ${by}`, sig.recipient.trim() && `for ${sig.recipient.trim()}`].filter(Boolean)
  return parts.join(' · ')
}

/** Footer line: date-only unless the user chose to sign this share. */
export function exportFooter(safe: boolean, hidden: number, date: string, who = ''): string {
  const base = safe
    ? `Share-safe copy · ${hidden} sensitive value${hidden === 1 ? '' : 's'} replaced · ${date}`
    : `Exported ${date}`
  return who ? `${base} · ${who}` : base
}

/** The whole shareable text (Markdown / copied text): body, rule, footer. */
export function shareText(body: string, footer: string): string {
  return `${body.replace(/\s*$/, '')}\n\n---\n*${footer}*\n`
}
