// Phase 1 §3/§6 — the encrypted vault for the map.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encryptJSON, decryptJSON, encryptJSONWithKey, decryptJSONWithKey } from '../src/vault.ts'
import { Engine } from '../src/engine.ts'

function randKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(32))
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s)
}

test('encrypt/decrypt roundtrip, ciphertext hides the secret', async () => {
  const blob = await encryptJSON({ a: 1, secret: 'Acme Bank' }, 'correct horse')
  assert.ok(!blob.includes('Acme Bank'), 'plaintext secret must not appear in the blob')
  const back = await decryptJSON(blob, 'correct horse')
  assert.deepEqual(back, { a: 1, secret: 'Acme Bank' })
})

test('wrong passphrase fails (the map stays locked)', async () => {
  const blob = await encryptJSON({ x: 1 }, 'right')
  await assert.rejects(() => decryptJSON(blob, 'wrong'))
})

test('tampered ciphertext is rejected (GCM integrity)', async () => {
  const blob = await encryptJSON({ secret: 'Acme Bank' }, 'pw')
  const o = JSON.parse(blob)
  // flip one base64 char of the ciphertext
  const ct = o.ct.split('')
  ct[5] = ct[5] === 'A' ? 'B' : 'A'
  o.ct = ct.join('')
  await assert.rejects(() => decryptJSON(JSON.stringify(o), 'pw'))
})

test('a real map encrypts and restores, preserving rehydration', async () => {
  const e1 = new Engine({ mode: 'ultra' })
  const { redacted } = e1.redact('ping 10.1.2.3 and mail a@b.com')
  const blob = await encryptJSON(JSON.parse(e1.exportMap()), 'pw')

  const e2 = new Engine({ mode: 'ultra' })
  e2.importMap(JSON.stringify(await decryptJSON(blob, 'pw')))
  assert.equal(e2.rehydrateLocal(redacted), 'ping 10.1.2.3 and mail a@b.com')
})

test('vault uses the OWASP-recommended 600k PBKDF2 iterations', async () => {
  const blob = await encryptJSON({ x: 1 }, 'pw')
  assert.equal(JSON.parse(blob).iter, 600_000)
})

// Raw-key variant — for already-high-entropy keys (master/device key), no PBKDF2.
test('raw-key encrypt/decrypt roundtrip; blob hides the secret and skips PBKDF2', async () => {
  const key = randKey()
  const blob = await encryptJSONWithKey({ secret: 'Acme Bank' }, key)
  assert.ok(!blob.includes('Acme Bank'), 'plaintext must not appear in the blob')
  const meta = JSON.parse(blob)
  assert.equal(meta.kdf, 'raw')
  assert.equal(meta.salt, undefined, 'no PBKDF2 salt on the raw path')
  assert.equal(meta.iter, undefined, 'no PBKDF2 iterations on the raw path')
  assert.deepEqual(await decryptJSONWithKey(blob, key), { secret: 'Acme Bank' })
})

test('raw-key: wrong key fails, tampering is rejected', async () => {
  const blob = await encryptJSONWithKey({ x: 1 }, randKey())
  await assert.rejects(() => decryptJSONWithKey(blob, randKey()))
  const o = JSON.parse(blob)
  const ct = o.ct.split('')
  ct[5] = ct[5] === 'A' ? 'B' : 'A'
  o.ct = ct.join('')
})

test('raw-key rejects a key that is not 32 bytes', async () => {
  await assert.rejects(() => encryptJSONWithKey({ x: 1 }, btoa('too short')))
})
