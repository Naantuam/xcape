// Phase 1 §3/§4 — the spine: reversible, typed, stable, persisted map;
// user-tagged pre-pass; system-wide overrides; fail-closed + preview.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

test('reversible: redact then rehydrate restores the original', () => {
  const e = new Engine({ mode: 'ultra' })
  const input = 'Email alice@acme.com from 10.0.0.9 key sk_live_ABCDEFGHIJ1234'
  const { redacted } = e.redact(input)
  assert.notEqual(redacted, input)
  assert.equal(e.rehydrateLocal(redacted), input)
})

test('typed placeholders carry the data kind', () => {
  const { redacted } = new Engine({ mode: 'ultra' }).redact('mail x@y.com ip 1.2.3.4')
  assert.match(redacted, /\{\{EMAIL_\d+_[a-z0-9]+\}\}/)
  assert.match(redacted, /\{\{IP_\d+_[a-z0-9]+\}\}/)
})

test('stable: the same value gets the same placeholder across calls', () => {
  const e = new Engine({ mode: 'ultra' })
  const a = e.redact('ip 1.2.3.4 here').redacted.match(/\{\{IP_\d+_[a-z0-9]+\}\}/)![0]
  const b = e.redact('again 1.2.3.4 there').redacted.match(/\{\{IP_\d+_[a-z0-9]+\}\}/)![0]
  assert.equal(a, b)
})

test('persisted: map survives export/import and keeps numbering stable', () => {
  const e1 = new Engine({ mode: 'ultra' })
  const first = e1.redact('ip 9.9.9.9')
  const ip1 = first.placeholders[0]
  const json = e1.exportMap()

  const e2 = new Engine({ mode: 'ultra' })
  e2.importMap(json)
  assert.equal(e2.rehydrateLocal(`here ${ip1}`), 'here 9.9.9.9')

  const r = e2.redact('old 9.9.9.9 new 8.8.8.8')
  assert.ok(r.redacted.includes(ip1), 'old value keeps its placeholder')
  assert.match(r.redacted, /\{\{IP_2_[a-z0-9]+\}\}/, 'new value continues numbering')
})

test('user-tagged term is redacted before the automatic pass', () => {
  const e = new Engine({ mode: 'general' })
  const { redacted, detections, placeholders } = e.redact('Project Falcon launches Q2', { userTags: ['Project Falcon'] })
  assert.ok(!redacted.includes('Project Falcon'))
  assert.equal(detections[0].source, 'user-tagged')
  assert.equal(e.rehydrateLocal(redacted), 'Project Falcon launches Q2')
  assert.ok(placeholders.length === 1)
})

test('system-wide override can disable a class', () => {
  const e = new Engine({ mode: 'ultra', overrides: { email: false } })
  const { redacted } = e.redact('reach me at bob@acme.com')
  assert.ok(redacted.includes('bob@acme.com'))
})

test('global customTerms are always redacted', () => {
  const e = new Engine({ mode: 'general', customTerms: ['Acme Bank'] })
  const { redacted } = e.redact('we onboarded Acme Bank today')
  assert.ok(!redacted.includes('Acme Bank'))
})

// A short payment-key form the DETECTOR misses (needs 10+ chars) but the
// residual backstop catches (6+) — a real "miss caught by the net" case.
const SLIPPED = 'token sk_live_ABC123'

test('fail-closed: residual risk needs approval before sending', () => {
  const e = new Engine({ mode: 'general', failClosed: true })
  const res = e.prepareForSend(SLIPPED)
  assert.equal(res.ok, false)
  assert.equal(res.needsApproval, true)
  assert.ok(res.warnings.length > 0)
})

test('fail-closed: explicit approval lets the send through', () => {
  const e = new Engine({ mode: 'general', failClosed: true })
  const res = e.prepareForSend(SLIPPED, { approved: true })
  assert.equal(res.ok, true)
})
