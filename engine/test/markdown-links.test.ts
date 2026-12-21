// The editor turns typed emails/URLs into Markdown links: [a@b.io](mailto:a@b.io).
// The email must be hidden in both places, and a placeholder must never be
// re-redacted as a "secret" (which produced {{SECRET_n}} wrapping {{EMAIL_n}}).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

test('a mailto link is hidden once, as an email, with no extra secret', () => {
  const e = new Engine({ mode: 'general' })
  const r = e.prepareForSend('Email [dana@northwind.io](mailto:dana@northwind.io) the draft by Friday.')
  assert.ok(r.redacted && !r.redacted.includes('dana@northwind.io'), `leaked: ${r.redacted}`)
  assert.deepEqual([...new Set(r.detections.map((d) => d.type))], ['EMAIL'])
  assert.ok(!/\{\{SECRET/.test(r.redacted!), `placeholder re-redacted: ${r.redacted}`)
  assert.equal(r.placeholders.length, 1)
})

test('a real password next to a placeholder is still redacted (fail safe)', () => {
  const e = new Engine({ mode: 'general' })
  const r = e.redact('login: {{EMAIL_1_x}} password=Hunter2!xyz')
  assert.ok(!r.redacted.includes('Hunter2!xyz'), `leaked: ${r.redacted}`)
  const r2 = e.redact('admin:{{EMAIL_1_x}}Hunter2!')
  assert.ok(!r2.redacted.includes('Hunter2!'), `leaked: ${r2.redacted}`)
})
