// Engine — ties the pieces together (Phase 1).
// Pipeline per redact(): user-tagged terms (pre-pass) -> dictionary/custom
// terms -> automatic detectors (priority order) -> residual scan. Produces the
// redacted text, a typed/stable map, the list of detections (for preview),
// warnings (for fail-closed), and the placeholders introduced THIS call (for
// scoped rehydration).

import { RedactionMap } from './map.ts'
import { DETECTORS, isPlaceholder, isPlaceholderOnly, residualScan } from './patterns.ts'
import type { Detector } from './patterns.ts'
import { defaultSettings } from './settings.ts'
import type { Settings } from './settings.ts'
import { inspectReply, unsafeUrlRanges, inUnsafeUrl } from './replyguard.ts'
import type { ReplyCheck } from './replyguard.ts'

export type Detection = {
  cls: string
  type: string
  placeholder: string
  original: string
  source: 'auto' | 'user-tagged' | 'dictionary'
  offset: number
}

export type Warning = { reason: string; snippet: string }

export type RedactResult = {
  redacted: string
  detections: Detection[]
  warnings: Warning[]
  /** Placeholders introduced in THIS call — pass to rehydrate() to scope a reply. */
  placeholders: string[]
}

export type PrepareResult = {
  ok: boolean
  blocked: boolean
  needsApproval: boolean
  redacted: string | null
  detections: Detection[]
  warnings: Warning[]
  placeholders: string[]
  reason?: string
}

/**
 * A tag can be a plain string, or carry a type (CLIENT/PERSON) and `aliases` —
 * other spellings of the SAME entity that collapse to one placeholder. Aliases
 * are DECLARED by the user, never inferred: the deterministic wall doesn't guess
 * that "Acme" means "Acme Bank Inc".
 */
export type Tag = string | { value: string; type?: string; aliases?: string[] }
export type RedactOpts = { userTags?: Tag[]; dictionary?: Tag[] }

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isWordChar(ch: string): boolean {
  return /\w/.test(ch)
}

// Build a case-insensitive matcher for a tag. Apply a word boundary only on a
// side that ends in a word char — so "Ada" won't hit "Adamawa", while special
// tags like "C++" / "@acme" still match.
function termRegex(value: string): RegExp {
  const left = isWordChar(value[0]) ? '(?<![\\w])' : ''
  const right = isWordChar(value[value.length - 1]) ? '(?![\\w])' : ''
  return new RegExp(left + escapeRegExp(value) + right, 'gi')
}

function normalizeTag(t: Tag): { value: string; type: string; aliases: string[] } {
  if (typeof t === 'string') return { value: t, type: 'TERM', aliases: [] }
  return { value: t.value, type: t.type ?? 'TERM', aliases: t.aliases ?? [] }
}

type Matcher = { spelling: string; canonical: string; restore: string; type: string; source: 'user-tagged' | 'dictionary' }

// Flatten every tag into (spelling -> entity) matchers. The declared value and
// all its aliases share the tag's canonical identity and restore spelling, so
// they collapse to one placeholder.
function buildMatchers(t: Tag, source: 'user-tagged' | 'dictionary', out: Matcher[]): void {
  const { value, type, aliases } = normalizeTag(t)
  if (!value) return
  const canonical = value.trim().toLowerCase()
  for (const spelling of [value, ...aliases]) {
    if (spelling && spelling.length > 0) out.push({ spelling, canonical, restore: value, type, source })
  }
}

export class Engine {
  settings: Settings
  map: RedactionMap

  constructor(settings: Partial<Settings> = {}, map?: RedactionMap) {
    this.settings = { ...defaultSettings(settings.mode), ...settings }
    this.map = map ?? new RedactionMap()
  }

  /** Is a data class on, given mode + user overrides? */
  classEnabled(cls: string): boolean {
    const override = this.settings.overrides[cls]
    if (override !== undefined) return override
    const d = DETECTORS.find((x) => x.cls === cls)
    if (!d) return true
    return this.settings.mode === 'ultra' ? d.ultra : d.general
  }

  redact(text: string, opts: RedactOpts = {}): RedactResult {
    const detections: Detection[] = []
    const placeholders = new Set<string>()
    let running = text

    const applyDetector = (d: Detector) => {
      running = running.replace(d.re, (...args: unknown[]) => {
        const m = args[0] as string
        const full = args[args.length - 1] as string
        const offset = args[args.length - 2] as number
        const groups = args.slice(1, args.length - 2) as string[]
        const value = d.pick ? d.pick(m, groups, offset, full, this.settings.mode) : m
        if (value == null || isPlaceholder(value) || isPlaceholderOnly(value)) return m
        const ph = this.map.intern(d.type, value, d.cls, 'auto')
        placeholders.add(ph)
        detections.push({ cls: d.cls, type: d.type, placeholder: ph, original: value, source: 'auto', offset })
        return value === m ? ph : m.split(value).join(ph)
      })
    }

    // 0. ATOMIC structured entities (email, internal hostnames) — claimed whole
    // BEFORE user tags, so a tag that is a substring of one (e.g. "Acme" inside
    // alice@acme.com) can't fragment it and leak the rest. See Detector.atomic.
    for (const d of DETECTORS) {
      if (d.atomic && this.classEnabled(d.cls)) applyDetector(d)
    }

    // 1. user-tagged + dictionary + global custom terms (exact, case-insensitive).
    // Declared value + aliases of one entity all share its canonical identity.
    const matchers: Matcher[] = []
    for (const t of opts.userTags ?? []) buildMatchers(t, 'user-tagged', matchers)
    for (const t of opts.dictionary ?? []) buildMatchers(t, 'dictionary', matchers)
    for (const t of this.settings.customTerms) buildMatchers(t, 'dictionary', matchers)
    // longest spelling first, so a short alias doesn't pre-empt a longer name
    matchers.sort((a, b) => b.spelling.length - a.spelling.length)

    for (const { spelling, canonical, restore, type, source } of matchers) {
      running = running.replace(termRegex(spelling), (m: string, ...rest: unknown[]) => {
        const offset = rest[rest.length - 2] as number
        const ph = this.map.intern(type, restore, 'term', source, canonical)
        placeholders.add(ph)
        detections.push({ cls: 'term', type, placeholder: ph, original: m, source, offset })
        return ph
      })
    }

    // 2. remaining automatic detectors in priority order, filtered by mode +
    // overrides (the atomic ones already ran in step 0).
    for (const d of DETECTORS) {
      if (d.atomic) continue
      if (!this.classEnabled(d.cls)) continue
      applyDetector(d)
    }

    const warnings = residualScan(running, (cls) => this.classEnabled(cls))
    return { redacted: running, detections, warnings, placeholders: [...placeholders] }
  }

  // Whitespace-tolerant (`{{ KEY_1_tag }}` resolves). Unknown/disallowed
  // placeholders are left verbatim — never resolved to a secret. A placeholder
  // inside a URL / link destination is ALSO left verbatim, on every path
  // (trusted or not): a secret in an image/link URL auto-exfiltrates the moment
  // the content is rendered, so it must never be put there. See unsafeUrlRanges.
  private _rehydrate(text: string, allowSet: Set<string> | null): string {
    const urlRanges = unsafeUrlRanges(text)
    return text.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (full: string, token: string, offset: number) => {
      if (inUnsafeUrl(urlRanges, offset)) return full
      const ph = `{{${token}}}`
      if (allowSet && !allowSet.has(ph)) return full
      const entry = this.map.resolve(ph)
      return entry ? entry.value : full
    })
  }

  // For UNTRUSTED model output. `allow` is REQUIRED (pass the request's
  // `placeholders`), so a secret from a different request can't be injected
  // into an unrelated reply. This is the fail-closed default — you can't call
  // it unscoped by accident.
  rehydrateReply(text: string, allow: Iterable<string>): string {
    return this._rehydrate(text, new Set(allow))
  }

  // For restoring YOUR OWN redacted documents (a trusted context) — restores
  // every known placeholder. Never use this on model output.
  rehydrateLocal(text: string): string {
    return this._rehydrate(text, null)
  }

  /**
   * Inspect an UNTRUSTED model reply BEFORE rehydrating it (Phase 2E return-path
   * guard). `allow` is the request's placeholders (the same set you pass to
   * rehydrateReply). Returns every anomaly — foreign / unresolved / mangled
   * placeholders and raw secret leaks — so the caller can fail-closed or warn.
   */
  checkReply(text: string, allow: Iterable<string>): ReplyCheck {
    return inspectReply(text, new Set(allow), this.map, (cls) => this.classEnabled(cls))
  }

  /**
   * Check + scoped-rehydrate in one pass. The rehydration is always safe (only
   * allowed, known placeholders resolve); `check` reports whether the reply was
   * clean, so the app can gate on it — e.g. block when an issue is a 'leak',
   * warn on the rest.
   */
  rehydrateReplyGuarded(text: string, allow: Iterable<string>): { check: ReplyCheck; rehydrated: string } {
    const allowSet = new Set(allow)
    const check = inspectReply(text, allowSet, this.map, (cls) => this.classEnabled(cls))
    const rehydrated = this._rehydrate(text, allowSet)
    return { check, rehydrated }
  }

  /** Gate before anything leaves the machine (Phase 1 §4.1 fail-closed + preview). */
  prepareForSend(text: string, opts: RedactOpts & { approved?: boolean } = {}): PrepareResult {
    try {
      const { redacted, detections, warnings, placeholders } = this.redact(text, opts)
      if (this.settings.failClosed && warnings.length > 0 && !opts.approved) {
        return { ok: false, blocked: false, needsApproval: true, redacted, detections, warnings, placeholders }
      }
      return { ok: true, blocked: false, needsApproval: false, redacted, detections, warnings, placeholders }
    } catch (e) {
      // Fail CLOSED: on any error, nothing goes out.
      return {
        ok: false,
        blocked: true,
        needsApproval: false,
        redacted: null,
        detections: [],
        warnings: [],
        placeholders: [],
        reason: e instanceof Error ? e.message : String(e),
      }
    }
  }

  exportMap(): string {
    return JSON.stringify(this.map.toJSON())
  }

  importMap(json: string): void {
    this.map = RedactionMap.fromJSON(JSON.parse(json))
  }
}
