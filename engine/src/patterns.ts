// Detectors — Phase 1 §1 (leak corpus) + §2.
// Each detector finds one class of sensitive data. They run in `priority`
// order (low first), so specific/structured patterns redact before broad ones.
// `general`/`ultra` are the per-mode defaults (the user can override — §4.3).

import type { Mode } from './settings.ts'

export type Detector = {
  cls: string
  type: string
  priority: number
  general: boolean
  ultra: boolean
  re: RegExp
  /** Optional: choose what substring of a match to redact (null = skip this match). */
  pick?: (m: string, groups: string[], offset: number, full: string, mode: Mode) => string | null
  /**
   * Run this detector BEFORE the user-tag pre-pass. For structured entities
   * whose character class excludes `{`/`}` (email, internal hostname): a user
   * tag that is a substring of one (tag `Acme` inside `alice@acme.com`) would
   * otherwise replace that substring first, inserting a `{{…}}` placeholder that
   * breaks the detector's own match and leaks the rest of the entity. Claiming
   * them whole first is safe — they're high-confidence and well-delimited — and
   * standalone occurrences of the tagged term are still caught by the pre-pass.
   * (Container detectors like db_url/url/cookie tolerate an inner placeholder via
   * `\S+`-style classes, so they don't need this.)
   */
  atomic?: boolean
}

const PLACEHOLDER_EXACT = /^\{\{[A-Za-z0-9_]+\}\}$/
export function isPlaceholder(v: string): boolean {
  return PLACEHOLDER_EXACT.test(v)
}

const PLACEHOLDER_ANY = /\{\{[A-Za-z0-9_]+\}\}/g
/**
 * A value that is only placeholders plus punctuation (e.g. `{{EMAIL_1_tag}})`
 * from a Markdown `mailto:` link) holds nothing new to hide: re-redacting it
 * would wrap a placeholder in another placeholder. Anything else in the value
 * — letters, digits — means it is NOT placeholder-only, so it still gets
 * redacted (fail safe).
 */
export function isPlaceholderOnly(v: string): boolean {
  if (!v.includes('{{')) return false
  return v.replace(PLACEHOLDER_ANY, '').replace(/[\s()[\]<>{}.,;:'"!?`*_~-]/g, '') === ''
}

function stripQuotes(v: string): string {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1)
  }
  return v
}

// For detectors with a capture group, redact the captured value (last group),
// not the whole match — e.g. `password=SECRET` redacts only SECRET.
function valuePick(_m: string, g: string[]): string | null {
  const raw = g[g.length - 1]
  if (!raw) return null
  const v = stripQuotes(raw)
  return isPlaceholder(v) ? null : v
}

function luhnValid(s: string): boolean {
  const d = s.replace(/\D/g, '')
  if (d.length < 13 || d.length > 19) return false
  let sum = 0
  let alt = false
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48
    if (alt) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    alt = !alt
  }
  return sum % 10 === 0
}

// A standalone `user:password` credential (e.g. `admin:P@ssw0rd!`). Only the
// password half is redacted, and only when it looks like a real secret — so
// `10:30` (a time), `ratio:value`, and `http://host` are left alone.
function credentialPick(_m: string, g: string[]): string | null {
  const val = g[g.length - 1]
  if (!val || isPlaceholder(val)) return null
  const complex = /[^A-Za-z0-9]/.test(val) || (/[0-9]/.test(val) && /[a-z]/.test(val) && /[A-Z]/.test(val))
  return complex ? val : null
}

// Comprehensive IPv6, including `::` compression (RFC-style). The leading/
// trailing lookarounds force the engine to backtrack to the MAXIMAL match, so a
// compressed address like `fe80::1ff:fe23:4567:890a` is captured whole rather
// than the degenerate `fe80::` prefix (which would leak the tail).
const IPV6 =
  /(?<![:0-9A-Fa-f])(?:(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}|(?:[A-Fa-f0-9]{1,4}:){1,7}:|(?:[A-Fa-f0-9]{1,4}:){1,6}:[A-Fa-f0-9]{1,4}|(?:[A-Fa-f0-9]{1,4}:){1,5}(?::[A-Fa-f0-9]{1,4}){1,2}|(?:[A-Fa-f0-9]{1,4}:){1,4}(?::[A-Fa-f0-9]{1,4}){1,3}|(?:[A-Fa-f0-9]{1,4}:){1,3}(?::[A-Fa-f0-9]{1,4}){1,4}|(?:[A-Fa-f0-9]{1,4}:){1,2}(?::[A-Fa-f0-9]{1,4}){1,5}|[A-Fa-f0-9]{1,4}:(?::[A-Fa-f0-9]{1,4}){1,6}|:(?::[A-Fa-f0-9]{1,4}){1,7})(?![:0-9A-Fa-f])/g

// Guard: don't redact `10:30:45` (a time) as an IPv6 address. Accept only if it
// has `::` compression, a hex letter, or the full 8-group form.
function ipv6Pick(m: string): string | null {
  if (/::/.test(m)) return m
  if (/[a-fA-F]/.test(m)) return m
  return m.split(':').length === 8 ? m : null
}

const list: Detector[] = [
  // --- high-confidence structured secrets (run first) ---
  { cls: 'private_key', type: 'KEY', priority: 10, general: true, ultra: true,
    re: /-----BEGIN[A-Z ]*PRIVATE KEY-----[\s\S]*?-----END[A-Z ]*PRIVATE KEY-----/g },

  { cls: 'db_url', type: 'DB_URL', priority: 12, general: true, ultra: true,
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqp):\/\/\S+/gi },

  { cls: 'key', type: 'KEY', priority: 14, general: true, ultra: true, re: /\bAKIA[0-9A-Z]{16}\b/g },
  { cls: 'key', type: 'KEY', priority: 14, general: true, ultra: true, re: /\b[sprk]k_(?:live|test)_[A-Za-z0-9]{10,}\b/g },
  { cls: 'key', type: 'KEY', priority: 14, general: true, ultra: true, re: /\bsk-(?:or-v1-)?[A-Za-z0-9]{20,}\b/g },
  { cls: 'key', type: 'KEY', priority: 14, general: true, ultra: true, re: /\bghp_[A-Za-z0-9]{36}\b/g },
  { cls: 'key', type: 'KEY', priority: 14, general: true, ultra: true, re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },

  { cls: 'key', type: 'TOKEN', priority: 16, general: true, ultra: true,
    re: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g },
  { cls: 'key', type: 'TOKEN', priority: 16, general: true, ultra: true,
    re: /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi },

  // password=VALUE / passwd: VALUE  -> redact only the value.
  // Lookbehind (not \b) so `DB_PASSWORD=...` matches but `compass=...` doesn't.
  { cls: 'secret', type: 'SECRET', priority: 18, general: true, ultra: true,
    re: /(?<![A-Za-z])(?:password|passwd|passphrase|pwd|pass|secret)\s*[:=]\s*("[^"]+"|'[^']+'|\S+)/gi,
    pick: valuePick },

  // user:password credential pair (conservative — see credentialPick)
  // Password value excludes ':' and '/' so it can't swallow IPv6 tails or URLs.
  { cls: 'secret', type: 'SECRET', priority: 19, general: true, ultra: true,
    re: /(?<![\w@/.:])[A-Za-z][\w.-]{1,30}:(?!\/\/)([^\s:/]{6,64})/g, pick: credentialPick },

  // cookies: header form, then bare name=value session tokens (common frameworks)
  { cls: 'cookie', type: 'COOKIE', priority: 20, general: true, ultra: true,
    re: /\b(?:Set-Cookie|Cookie):\s*[^\n\r]+/gi },
  { cls: 'cookie', type: 'COOKIE', priority: 21, general: true, ultra: true,
    re: /\b(?:PHPSESSID|JSESSIONID|ASP\.NET_SessionId|laravel_session|connect\.sid|sessionid|session|sid|csrf[-_]?token|xsrf-token|jwt|auth_token|access_token|refresh_token|id_token|remember_token|token|api[_-]?key)=([^\s;"']+)/gi,
    pick: valuePick },

  { cls: 'email', type: 'EMAIL', priority: 22, general: true, ultra: true, atomic: true,
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },

  { cls: 'card', type: 'CARD', priority: 24, general: true, ultra: true,
    re: /\b(?:\d[ -]?){13,19}\b/g, pick: (m) => (luhnValid(m) ? m : null) },

  { cls: 'mac', type: 'MAC', priority: 26, general: true, ultra: true,
    re: /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g },

  // IPv6 (full + :: compression), with a time/decimal guard
  { cls: 'ip', type: 'IP', priority: 28, general: true, ultra: true, re: IPV6, pick: ipv6Pick },
  // IPv4 (strict octets)
  { cls: 'ip', type: 'IP', priority: 30, general: true, ultra: true,
    re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },

  // 10-digit bank account: redact when context says "account/bank", or always in ultra.
  // By design, a BARE 10-digit number in general mode is NOT redacted (user's call — tag it).
  { cls: 'account', type: 'ACCOUNT', priority: 32, general: true, ultra: true,
    re: /\b\d{10}\b/g,
    pick: (m, _g, offset, full, mode) => {
      const before = full.slice(Math.max(0, offset - 25), offset).toLowerCase()
      if (/(account|acct|a\/c|nuban|bank)/.test(before)) return m
      return mode === 'ultra' ? m : null
    } },

  // phones: Nigerian mobile (11 digits, separators allowed) — general+ultra
  { cls: 'phone', type: 'PHONE', priority: 34, general: true, ultra: true,
    re: /(?:\+?234|0)[-\s]?[789]\d{2}[-\s]?\d{3}[-\s]?\d{4}/g },
  // broad international — ultra only (noisier)
  { cls: 'phone', type: 'PHONE', priority: 35, general: false, ultra: true,
    re: /\+\d{1,3}[-\s]?\(?\d{2,4}\)?[-\s]?\d{3}[-\s]?\d{3,4}/g },

  // hashes — noisy, so ultra-only by default
  { cls: 'hash', type: 'HASH', priority: 36, general: false, ultra: true,
    re: /\b[0-9a-fA-F]{64}\b|\b[0-9a-fA-F]{40}\b|\b[0-9a-fA-F]{32}\b/g },

  // internal hostnames (.local/.internal/...) — general; generic domains are not redacted
  { cls: 'hostname', type: 'HOST', priority: 38, general: true, ultra: true, atomic: true,
    re: /\b(?:[a-z0-9-]+\.)+(?:local|internal|corp|lan|intranet)\b/gi },

  // full URLs — off in general (don't shred links in a plan), on in ultra
  { cls: 'url', type: 'URL', priority: 40, general: false, ultra: true,
    re: /\bhttps?:\/\/[^\s<>()"']+/gi },
]

export const DETECTORS: Detector[] = [...list].sort((a, b) => a.priority - b.priority)

// Residual scan — after redaction, look for anything still secret-shaped.
// Feeds fail-closed / preview (§4.1). Placeholders are stripped first so they
// never trip it. It is SETTINGS-AWARE: it only flags a class the user left ON,
// so e.g. git commit hashes don't nag when hashes are off in general mode.
export function residualScan(
  text: string,
  isEnabled: (cls: string) => boolean = () => true,
): { reason: string; snippet: string }[] {
  const stripped = text.replace(/\{\{[A-Za-z0-9_]+\}\}/g, ' ')
  const checks: [RegExp, string, string][] = [
    [/-----BEGIN[A-Z ]*PRIVATE KEY-----/, 'private key block', 'private_key'],
    [/\b[sprk]k_(?:live|test)_[A-Za-z0-9]{6,}/, 'payment key pattern', 'key'],
    [/\b[0-9a-fA-F]{32,}\b/, 'long hex string (possible hash or key)', 'hash'],
    [/\b\d{12,}\b/, 'long digit run (possible card/account/ID)', 'card'],
  ]
  const warnings: { reason: string; snippet: string }[] = []
  for (const [re, reason, cls] of checks) {
    if (!isEnabled(cls)) continue
    const m = stripped.match(re)
    if (m) warnings.push({ reason, snippet: m[0].slice(0, 12) + '…' })
  }
  return warnings
}
