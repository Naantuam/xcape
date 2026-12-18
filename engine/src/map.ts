// The map — Phase 1 §3, the spine.
// Reversible (redact <-> rehydrate), typed + numbered placeholders, stable
// (same identity -> same placeholder), and serialisable so it can be persisted
// and encrypted (see vault.ts).
//
// Placeholders carry a per-VAULT random tag, e.g. {{KEY_1_9x4f2a}}, so a token
// the model guesses or hallucinates (a bare {{KEY_1}}) matches nothing. The tag
// is per-vault (not per-session), so tokens stay stable across sessions —
// Accountability Memory still works.

export type MapEntry = {
  placeholder: string
  type: string
  cls: string
  /** The identity key this placeholder is stable on (canonical for tags, exact value otherwise). */
  key: string
  /** The value restored on rehydration (the declared tag spelling, or the exact secret). */
  value: string
  source: 'auto' | 'user-tagged' | 'dictionary'
  firstSeen: string
}

type MapJSON = { tag: string; counters: [string, number][]; entries: MapEntry[] }

function randomTag(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export class RedactionMap {
  /** Per-vault random id woven into every placeholder, making tokens unguessable. */
  readonly tag: string
  private valueToPh = new Map<string, string>()
  private phToEntry = new Map<string, MapEntry>()
  private counters = new Map<string, number>()

  constructor(tag?: string) {
    this.tag = tag ?? randomTag()
  }

  // Return the stable placeholder for an identity, creating a typed+numbered+
  // tagged one on first sight. `idKey` is the identity (defaults to `value`);
  // pass a canonical key (e.g. a lower-cased tag) so every spelling of one
  // entity collapses to a single placeholder, restored to `value`.
  intern(type: string, value: string, cls: string, source: MapEntry['source'], idKey?: string): string {
    const key = idKey ?? value
    const existing = this.valueToPh.get(key)
    if (existing) return existing
    const n = (this.counters.get(type) ?? 0) + 1
    this.counters.set(type, n)
    const placeholder = `{{${type}_${n}_${this.tag}}}`
    const entry: MapEntry = { placeholder, type, cls, key, value, source, firstSeen: new Date().toISOString() }
    this.valueToPh.set(key, placeholder)
    this.phToEntry.set(placeholder, entry)
    return placeholder
  }

  resolve(placeholder: string): MapEntry | undefined {
    return this.phToEntry.get(placeholder)
  }

  entries(): MapEntry[] {
    return [...this.phToEntry.values()]
  }

  toJSON(): MapJSON {
    return { tag: this.tag, counters: [...this.counters.entries()], entries: this.entries() }
  }

  static fromJSON(data: MapJSON | null | undefined): RedactionMap {
    const m = new RedactionMap(data?.tag)
    if (!data) return m
    for (const [k, v] of data.counters ?? []) m.counters.set(k, v)
    for (const e of data.entries ?? []) {
      m.valueToPh.set(e.key ?? e.value, e.placeholder)
      m.phToEntry.set(e.placeholder, e)
    }
    return m
  }
}
