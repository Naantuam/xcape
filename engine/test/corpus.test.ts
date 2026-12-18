// Phase 1 §1 — the leak corpus. Each case was a confirmed leak in the old
// engine. Redacted output must NOT contain the secret, and must contain a
// typed placeholder. Run in ultra mode so every class is on.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

const ultra = () => new Engine({ mode: 'ultra' })

const cases: [name: string, input: string, leaked: string][] = [
  ['stripe key',   'key is sk_live_51Abc1234567890XYZ done',                 'sk_live_51Abc1234567890XYZ'],
  ['password',     'db password=S3cr3tP@ss! ok',                             'S3cr3tP@ss'],
  ['ipv6',         'host 2001:0db8:85a3:0000:0000:8a2e:0370:7334 up',        '2001:0db8:85a3'],
  ['hostname',     'ping api.acme.local now',                                'api.acme.local'],
  ['phone (NG)',   'call 08031234567 today',                                 '08031234567'],
  ['credit card',  'card 4111 1111 1111 1111 end',                          '4111 1111 1111 1111'],
  ['nuban',        'account 0123456789 at bank',                            '0123456789'],
  ['db url',       'DATABASE_URL=postgres://u:p@db.host:5432/app here',      'postgres://u:p@db.host'],
  ['cookie',       'Cookie leaked session=abc123def456xyz; path=/',          'abc123def456xyz'],
  ['ipv4',         'server 10.0.0.5 online',                                 '10.0.0.5'],
]

for (const [name, input, leaked] of cases) {
  test(`no leak: ${name}`, () => {
    const { redacted } = ultra().redact(input)
    assert.ok(!redacted.includes(leaked), `leaked secret in: ${redacted}`)
    assert.match(redacted, /\{\{[A-Z0-9_]+_\d+_[a-z0-9]+\}\}/, `no placeholder in: ${redacted}`)
  })
}

test('general mode keeps ordinary URLs (no over-redaction)', () => {
  const { redacted } = new Engine({ mode: 'general' }).redact('see https://example.com/pricing')
  assert.ok(redacted.includes('https://example.com/pricing'))
})

test('ultra mode redacts URLs', () => {
  const { redacted } = new Engine({ mode: 'ultra' }).redact('see https://example.com/pricing')
  assert.ok(!redacted.includes('example.com'))
})
