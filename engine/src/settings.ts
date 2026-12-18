// Settings — the user-controlled redaction policy (Phase 1 §4.3).
// `mode` sets defaults; `overrides` let the user force any data class on/off
// system-wide; `customTerms` are always-redact strings the user adds globally.

export type Mode = 'general' | 'ultra'

export type Settings = {
  mode: Mode
  /** Fail-closed: block a send when residual risk is detected and not approved. */
  failClosed: boolean
  /** Per-class on/off override, keyed by data class (e.g. { email: false }). */
  overrides: Record<string, boolean>
  /** Global always-redact terms (e.g. a project codename). */
  customTerms: string[]
}

export function defaultSettings(mode: Mode = 'general'): Settings {
  return { mode, failClosed: true, overrides: {}, customTerms: [] }
}

// Catalogue for a settings UI: every toggle the user sees, with its per-mode
// default. The engine's real defaults live on each detector; this mirrors them.
export const DATA_CLASSES: { cls: string; label: string; general: boolean; ultra: boolean }[] = [
  { cls: 'key',         label: 'API keys & tokens',        general: true,  ultra: true },
  { cls: 'private_key', label: 'Private keys',             general: true,  ultra: true },
  { cls: 'db_url',      label: 'Database URLs',            general: true,  ultra: true },
  { cls: 'secret',      label: 'Passwords',                general: true,  ultra: true },
  { cls: 'cookie',      label: 'Cookies / session tokens', general: true,  ultra: true },
  { cls: 'email',       label: 'Email addresses',          general: true,  ultra: true },
  { cls: 'card',        label: 'Credit cards',             general: true,  ultra: true },
  { cls: 'account',     label: 'Bank accounts (NUBAN)',    general: true,  ultra: true },
  { cls: 'ip',          label: 'IP addresses',             general: true,  ultra: true },
  { cls: 'mac',         label: 'MAC addresses',            general: true,  ultra: true },
  { cls: 'phone',       label: 'Phone numbers',            general: true,  ultra: true },
  { cls: 'hash',        label: 'Hashes',                   general: false, ultra: true },
  { cls: 'hostname',    label: 'Internal hostnames',       general: true,  ultra: true },
  { cls: 'url',         label: 'URLs',                     general: false, ultra: true },
]
