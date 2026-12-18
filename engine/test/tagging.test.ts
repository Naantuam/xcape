// Phase 1 §4.2 — in general mode, user tagging is the main protection, so it
// has to be reliable: case-insensitive, boundary-safe, typeable, and ONE entity
// must map to ONE placeholder (for the model and Accountability Memory).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

test('tags are case-insensitive', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('acme bank and ACME Bank both raised', { userTags: ['Acme Bank'] })
  assert.ok(!/acme bank/i.test(redacted), `case variant leaked: ${redacted}`)
})

test('one entity -> one placeholder across spellings', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted, placeholders } = e.redact('ACME Bank, Acme Bank and acme bank', { userTags: ['Acme Bank'] })
  // all three spellings collapse to a single placeholder
  assert.equal(placeholders.length, 1, `expected one entity, got: ${placeholders.join(', ')}`)
  const count = redacted.split(placeholders[0]).length - 1
  assert.equal(count, 3, `placeholder should appear 3x: ${redacted}`)
  // rehydrates to the declared (canonical) spelling
  assert.equal(e.rehydrateLocal(redacted), 'Acme Bank, Acme Bank and Acme Bank')
})

test('declared aliases collapse to one entity', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted, placeholders } = e.redact('Acme Bank, aka Acme or ACME Ltd, met us', {
    userTags: [{ value: 'Acme Bank', type: 'CLIENT', aliases: ['Acme', 'ACME Ltd'] }],
  })
  // every spelling resolves to ONE placeholder
  assert.equal(placeholders.length, 1, `aliases should share one placeholder: ${placeholders.join(', ')}`)
  assert.ok(!redacted.includes('Acme Bank'))
  assert.ok(!redacted.includes('ACME Ltd'))
  assert.ok(!/\bAcme\b/i.test(redacted), `an alias leaked: ${redacted}`)
  // all restore to the declared spelling
  assert.equal(e.rehydrateLocal(redacted), 'Acme Bank, aka Acme Bank or Acme Bank, met us')
})

test('aliases keep one identity across sessions', () => {
  const s1 = new Engine({ mode: 'general' })
  const r1 = s1.redact('Acme Bank', { userTags: [{ value: 'Acme Bank', type: 'CLIENT', aliases: ['Acme'] }] })
  const ph = r1.placeholders[0]
  const s2 = new Engine({ mode: 'general' })
  s2.importMap(s1.exportMap())
  // a later session uses just the alias -> same placeholder
  const r2 = s2.redact('spoke to Acme', { userTags: [{ value: 'Acme Bank', type: 'CLIENT', aliases: ['Acme'] }] })
  assert.ok(r2.redacted.includes(ph), `alias identity not stable: ${r2.redacted} vs ${ph}`)
})

test('tag identity is stable across sessions (Accountability Memory)', () => {
  // Session 1: tag the entity, note its placeholder, save the vault.
  const s1 = new Engine({ mode: 'general' })
  const r1 = s1.redact('met Acme Bank', { userTags: ['Acme Bank'] })
  const ph = r1.placeholders[0]
  const json = s1.exportMap()

  // "Next Tuesday": a fresh engine loads the same vault, a DIFFERENT spelling.
  const s2 = new Engine({ mode: 'general' })
  s2.importMap(json)
  const r2 = s2.redact('emailed acme bank again', { userTags: ['Acme Bank'] })

  // Same placeholder across sessions and spellings — the memory thread holds.
  assert.ok(r2.redacted.includes(ph), `tag identity not stable across sessions: ${r2.redacted} vs ${ph}`)
})

test('tags do not match inside other words (no "Adamawa" corruption)', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('Adamawa state', { userTags: ['Ada'] })
  assert.equal(redacted, 'Adamawa state')
})

test('a tag still matches as a whole word', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('Ada met Bob', { userTags: ['Ada'] })
  assert.ok(!/\bAda\b/.test(redacted), `whole-word tag not redacted: ${redacted}`)
  assert.match(redacted, /\{\{TERM_\d+_[a-z0-9]+\}\}/)
})

test('special-character tags work (C++)', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('we use C++ here', { userTags: ['C++'] })
  assert.ok(!redacted.includes('C++'), `special tag leaked: ${redacted}`)
})

test('tags can be typed (CLIENT / PERSON)', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('from Acme, signed Tunde', {
    userTags: [{ value: 'Acme', type: 'CLIENT' }, { value: 'Tunde', type: 'PERSON' }],
  })
  assert.match(redacted, /\{\{CLIENT_\d+_[a-z0-9]+\}\}/)
  assert.match(redacted, /\{\{PERSON_\d+_[a-z0-9]+\}\}/)
})

test('tagged terms rehydrate', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('Project Falcon ships', { userTags: ['Project Falcon'] })
  assert.equal(e.rehydrateLocal(redacted), 'Project Falcon ships')
})

test('a tag that is a substring of an email does NOT fragment the email', () => {
  // Round-3 finding: tag "Acme" (alias of the client) sits inside alice@acme.com.
  // The email must be claimed whole (atomic, before tags) so the local part and
  // TLD can't leak; the standalone "Acme deal" is still redacted by the tag.
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('Email alice@acme.com about the Acme deal', {
    userTags: [{ value: 'Acme Bank', type: 'CLIENT', aliases: ['Acme'] }],
  })
  // nothing of the email leaks — not the local part, not the TLD
  assert.ok(!redacted.includes('alice@'), `email local part leaked: ${redacted}`)
  assert.ok(!/\.com/.test(redacted), `email TLD leaked: ${redacted}`)
  assert.match(redacted, /\{\{EMAIL_\d+_[a-z0-9]+\}\}/)
  // and the standalone tagged term is still redacted
  assert.ok(!/\bAcme\b/i.test(redacted), `standalone tag leaked: ${redacted}`)
  assert.match(redacted, /\{\{CLIENT_\d+_[a-z0-9]+\}\}/)
})

test('a tag that is a substring of an internal hostname does NOT fragment it', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted } = e.redact('ssh into acme.internal now', {
    userTags: [{ value: 'Acme', type: 'CLIENT' }],
  })
  // the whole hostname is redacted — ".internal" must not leak
  assert.ok(!/internal/i.test(redacted), `hostname fragment leaked: ${redacted}`)
  assert.match(redacted, /\{\{HOST_\d+_[a-z0-9]+\}\}/)
})
