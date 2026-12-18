// Vault — Phase 1 §3 (encrypted map) and §6.
// The map is the Rosetta Stone (it un-does all redaction), so it is encrypted
// at rest. AES-256-GCM with a key derived from a passphrase via PBKDF2.
// Uses the Web Crypto API only, so it runs identically in the browser (Tauri
// frontend) and in Node 20+.

const enc = new TextEncoder()
const dec = new TextDecoder()

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64)
  const bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return bytes
}

// OWASP-recommended iteration count for PBKDF2-HMAC-SHA256 (as of 2024+).
const ITERATIONS = 600_000

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase) as BufferSource, 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** Encrypt any JSON-serialisable value to a self-describing blob (a JSON string). */
export async function encryptJSON(obj: unknown, passphrase: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(passphrase, salt, ITERATIONS)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    enc.encode(JSON.stringify(obj)) as BufferSource,
  )
  return JSON.stringify({
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    ct: toB64(ct),
  })
}

/** Decrypt a blob from encryptJSON. Throws on a wrong passphrase or tampering. */
export async function decryptJSON<T = unknown>(blob: string, passphrase: string): Promise<T> {
  const o = JSON.parse(blob) as { salt: string; iv: string; ct: string; iter?: number }
  // Use the blob's own iteration count so vaults written at an older cost still open.
  const key = await deriveKey(passphrase, fromB64(o.salt), o.iter ?? 200_000)
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(o.iv) as BufferSource },
    key,
    fromB64(o.ct) as BufferSource,
  )
  return JSON.parse(dec.decode(pt)) as T
}

// --- raw-key variants (no PBKDF2) ----------------------------------------
// For an ALREADY-high-entropy 32-byte key (base64), e.g. a random master key.
// PBKDF2 exists to stretch weak passphrases; running it to "wrap" a random key
// is pure waste, and on a hot path (every save) it costs ~0.4s of CPU. These
// import the key directly. Never use them with a passphrase.

async function importRawKey(keyB64: string): Promise<CryptoKey> {
  const raw = fromB64(keyB64)
  if (raw.length !== 32) throw new Error('raw AES key must be 32 bytes (base64)')
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Encrypt JSON with a random 32-byte key (base64). No PBKDF2 — for keys, not passphrases. */
export async function encryptJSONWithKey(obj: unknown, keyB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await importRawKey(keyB64)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    enc.encode(JSON.stringify(obj)) as BufferSource,
  )
  return JSON.stringify({ v: 1, kdf: 'raw', iv: toB64(iv), ct: toB64(ct) })
}

/** Decrypt a blob from encryptJSONWithKey. Throws on a wrong key or tampering. */
export async function decryptJSONWithKey<T = unknown>(blob: string, keyB64: string): Promise<T> {
  const o = JSON.parse(blob) as { iv: string; ct: string }
  const key = await importRawKey(keyB64)
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(o.iv) as BufferSource },
    key,
    fromB64(o.ct) as BufferSource,
  )
  return JSON.parse(dec.decode(pt)) as T
}
