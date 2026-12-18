// Phase 1 — GENERAL MODE is the default the first founders use. Every class
// that settings.ts marks ON for general mode must actually hold up here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/engine.ts'

const g = () => new Engine({ mode: 'general' })

// Classes that are ON in general mode MUST be redacted (these were the leaks).
const mustRedact: [name: string, input: string, leaked: string][] = [
  ['env password (DB_ prefix)', 'DB_PASSWORD=hunter2secret', 'hunter2secret'],
  ['user:pass credential',      'login admin:P@ssw0rd! works', 'P@ssw0rd'],
  ['PHPSESSID cookie',          'Set via PHPSESSID=abc123xyz987; path=/', 'abc123xyz987'],
  ['phone +234 spaced',         'call +234 800 555 0199 now', '0199'],
  ['phone 0 dashed',            'call 0800-555-0199 now', '0199'],
  ['phone plain',               'call 08031234567', '08031234567'],
  ['stripe key',                'key sk_live_51Abc1234567890XYZ', 'sk_live_51Abc1234567890XYZ'],
  ['email',                     'reach bob@acme.com', 'bob@acme.com'],
  ['ipv4',                      'host 10.0.0.5', '10.0.0.5'],
]

for (const [name, input, leaked] of mustRedact) {
  test(`general redacts: ${name}`, () => {
    const { redacted } = g().redact(input)
    assert.ok(!redacted.includes(leaked), `leaked in general mode: ${redacted}`)
    assert.match(redacted, /\{\{[A-Z0-9_]+_\d+_[a-z0-9]+\}\}/, `no placeholder: ${redacted}`)
  })
}

// General mode is deliberately light: these are the USER'S call (tag them), not
// bugs. They must be LEFT ALONE so the tool doesn't over-redact ordinary text.
const mustKeep: [name: string, input: string][] = [
  ['bare 10-digit, no context', 'order 0123456789 shipped'],
  ['untagged company name',     'we met Acme Bank today'],
  ['ordinary URL',              'see https://example.com/pricing'],
  ['a time, not an IPv6',       'standup at 10:30:45 today'],
  ['compass= is not a password','set compass=north on the map'],
  ['prose colon, not a cred',   'Note: remember to follow up'],
]

for (const [name, input] of mustKeep) {
  test(`general keeps (no over-redaction): ${name}`, () => {
    const { redacted } = g().redact(input)
    assert.equal(redacted, input, `over-redacted: ${redacted}`)
  })
}

// IPv6 must redact whole (no partial `fe80::` leak) in both modes.
test('ipv6 with :: is fully redacted (no partial leak)', () => {
  const { redacted } = g().redact('host fe80::1ff:fe23:4567:890a up')
  assert.ok(!redacted.includes('fe80'), `partial ipv6 leak: ${redacted}`)
  assert.ok(!redacted.includes('890a'))
  assert.match(redacted, /\{\{IP_\d+_[a-z0-9]+\}\}/)
})

// A git commit hash must NOT nag for approval in general mode (hashes are off).
test('git commit hash does not trigger approval in general mode', () => {
  const sha = 'see commit 0123456789abcdef0123456789abcdef01234567'
  const res = g().prepareForSend(sha)
  assert.equal(res.ok, true)
  assert.equal(res.needsApproval, false)
})
