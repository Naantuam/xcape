// Captured images (req #2/#3, 2026-12-22). Screenshots often show secrets, so
// an image is never a plain file: it is shrunk, then stored ENCRYPTED with the
// workspace master key in `.xcape/attachments/<id>.enc`, and a note refers to
// it as `![Screenshot …](xcape-att:<id>)`. Images never go to the AI or into
// shared/exported copies — there they become a short "[screenshot]" mention;
// only the text read from them (redacted, reviewed) can be sent.

export const ATT_SCHEME = 'xcape-att:'
export const ATT_DIR = '.xcape/attachments'

const ATT_LINK = /!\[([^\]]*)\]\(xcape-att:[A-Za-z0-9_-]+\)/g

export function attachmentPath(id: string): string {
  return `${ATT_DIR}/${id}.enc`
}

/** `xcape-att:<id>` → `<id>`, or null for any other source. */
export function attachmentId(src: string | null | undefined): string | null {
  const m = /^xcape-att:([A-Za-z0-9_-]+)$/.exec(src ?? '')
  return m ? m[1] : null
}

export function newAttachmentId(): string {
  const b = crypto.getRandomValues(new Uint8Array(9))
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Markdown for an attached image. */
export function attachmentMarkdown(id: string, label: string): string {
  return `![${label.replace(/[[\]]/g, '')}](${ATT_SCHEME}${id})`
}

// Images written straight into the text (data: URLs, e.g. from an imported .md
// file). Redaction can't see inside a picture, so these never leave either.
const DATA_IMG_MD = /!\[([^\]]*)\]\(\s*<?data:[^)]*\)/gi
const DATA_IMG_HTML = /<img\b[^>]*?\bsrc\s*=\s*["']?\s*data:[^>]*>/gi
const DATA_URL = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=._-]+)*;base64,[A-Za-z0-9+/=]+/gi

/**
 * Replace every image with a plain mention — for anything that leaves the note
 * (AI, shared/exported copies). Xcape's own encrypted images and any image
 * embedded in the text as a data: URL; any other leftover data: payload is cut.
 */
export function stripAttachments(md: string, mention = (label: string) => `[${label || 'image'} — kept encrypted in Xcape]`): string {
  return md
    .replace(ATT_LINK, (_m, label: string) => mention(label.trim()))
    .replace(DATA_IMG_MD, (_m, label: string) => `[${label.trim() || 'image'} — image not sent]`)
    .replace(DATA_IMG_HTML, '[image — not sent]')
    .replace(DATA_URL, '[embedded data — not sent]')
}

/** Every attachment id a piece of text refers to. */
export function referencedAttachments(md: string): Set<string> {
  return new Set([...md.matchAll(/xcape-att:([A-Za-z0-9_-]+)/g)].map((m) => m[1]))
}

/**
 * Attachment files (`<id>.enc` names) that no note refers to any more and that
 * aren't in `keep` (images made this session: an undo can bring their link back).
 */
export function unusedAttachmentFiles(files: string[], notes: string[], keep: ReadonlySet<string> = new Set()): string[] {
  const used = new Set<string>()
  for (const n of notes) for (const id of referencedAttachments(n)) used.add(id)
  return files.filter((f) => {
    const m = /^([A-Za-z0-9_-]+)\.enc$/.exec(f)
    return m !== null && !used.has(m[1]) && !keep.has(m[1])
  })
}

// The open workspace registers how to decrypt an attachment (it holds the key).
type Resolver = (id: string) => Promise<string | null>
let resolver: Resolver | null = null
const cache = new Map<string, Promise<string | null>>()

export function setAttachmentResolver(r: Resolver | null): void {
  resolver = r
  cache.clear()
}

/** A data: URL for the attachment, decrypted on this computer (cached), or null. */
export function resolveAttachment(id: string): Promise<string | null> {
  if (!resolver) return Promise.resolve(null)
  let p = cache.get(id)
  if (!p) {
    p = resolver(id).catch(() => null)
    cache.set(id, p)
  }
  return p
}

/** Shrink an image for storage: JPEG, longest side at most `max` px. */
export async function shrinkImage(img: Blob, max = 1600, quality = 0.85): Promise<string> {
  const bmp = await createImageBitmap(img)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  return canvas.toDataURL('image/jpeg', quality)
}
