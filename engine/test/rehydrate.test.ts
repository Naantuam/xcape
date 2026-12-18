// Phase 1 §3/§4 — rehydration must not leak. Two methods make the safe path the
// default: rehydrateReply(text, placeholders) for untrusted model output
// (scoped, required), rehydrateLocal(text) for your own documents.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

test('rehydrateReply blocks a secret from a different request', () => {
  const e = new Engine({ mode: 'ultra' })

  // An earlier request redacted a doc containing a real key.
  const prior = e.redact('key sk_live_ABCDEFGHIJ1234567')
  const keyPh = prior.placeholders.find((p) => p.startsWith('{{KEY'))!

  // A NEW request: a harmless prompt with no secret.
  const req = e.redact('write an investor summary')

  // The model reply echoes the earlier placeholder.
  const reply = `Summary for ${keyPh}.`

  // Scoped to THIS request -> the key must NOT come back.
  const out = e.rehydrateReply(reply, req.placeholders)
  assert.ok(!out.includes('sk_live_'), `rehydration leaked a cross-request secret: ${out}`)
  assert.ok(out.includes(keyPh), 'disallowed placeholder should be left verbatim')

  // When that placeholder IS allowed, it resolves normally.
  const out2 = e.rehydrateReply(reply, [keyPh])
  assert.ok(out2.includes('sk_live_ABCDEFGHIJ1234567'))
})

test('rehydrateReply tolerates whitespace inside the braces', () => {
  const e = new Engine({ mode: 'ultra' })
  const { redacted, placeholders } = e.redact('ip 10.1.2.3')
  const spaced = redacted.replace('{{', '{{ ').replace('}}', ' }}')
  assert.equal(e.rehydrateReply(spaced, placeholders), 'ip 10.1.2.3')
})

test('unguessable tokens: a bare/guessed placeholder does not resolve', () => {
  const e = new Engine({ mode: 'ultra' })
  e.redact('key sk_live_ABCDEFGHIJ1234567') // real token is {{KEY_1_<tag>}}
  // A model guessing the shape without the per-vault tag matches nothing.
  assert.equal(e.rehydrateLocal('{{KEY_1}} and {{key_1}}'), '{{KEY_1}} and {{key_1}}')
})

test('rehydrateLocal restores your own redacted document', () => {
  const e = new Engine({ mode: 'ultra' })
  const { redacted } = e.redact('ping 10.9.8.7')
  assert.equal(e.rehydrateLocal(redacted), 'ping 10.9.8.7')
})
