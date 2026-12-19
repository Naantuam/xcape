// Wrapped-key envelope — the local half of the zero-knowledge design.
//
// A random MASTER KEY encrypts the redaction map (and later conversations) at
// rest. The master key is itself wrapped two ways:
//   1. by a DEVICE KEY — random, stored on this machine (localStorage for now;
//      OS keychain later). Lets the known device open the vault with no prompt.
//   2. by the user's PASSPHRASE — the recovery factor. On a new device you enter
//      it and the same master key comes back.
//
// The ciphertext the (future) VPS will sync is wrapped by the passphrase only,
// so the server never holds the master key, the device key, or any plaintext —
// zero-knowledge. Nothing here talks to a server yet; it is all local.
//
// Crypto primitives come from the engine (AES-256-GCM, PBKDF2-600k).

import { encryptJSON, decryptJSON, encryptJSONWithKey, decryptJSONWithKey } from '@engine'
import { store } from './store.ts'

// Decrypt a blob wrapped by a random KEY (master key / device key). Dispatches on
// the blob's kdf: new blobs are raw-key (no PBKDF2); pre-existing ones used
// PBKDF2 (key-as-passphrase) and still open, migrating to raw on next write.
async function decryptKeyed<T>(blob: string, keyB64: string): Promise<T> {
  let kdf: string | undefined
  try {
    kdf = (JSON.parse(blob) as { kdf?: string }).kdf
  } catch {
    kdf = undefined
  }
  return kdf === 'raw' ? decryptJSONWithKey<T>(blob, keyB64) : decryptJSON<T>(blob, keyB64)
}

const KEYS_PATH = '.xcape/keys.json'
const MAP_PATH = '.xcape/map.enc'
const CONVOS_PATH = '.xcape/conversations.enc'
const PREFS_PATH = '.xcape/prefs.enc' // privacy tags + redaction settings
const COMMITMENTS_PATH = '.xcape/commitments.enc' // accountability memory (redacted text only)
const DEVICE_KEY_LS = 'xcape.deviceKey.v1'

type KeysFile = {
  v: 1
  /** master key wrapped by the passphrase (the recovery + future-sync copy). */
  mkByPass: string
  /** master key wrapped by each registered device's key, keyed by deviceId. */
  mkByDevice: Record<string, string>
}

type DeviceKey = { deviceId: string; key: string }

export type VaultStatus = 'absent' | 'device-ready' | 'needs-passphrase' | 'corrupt'

function randomKeyString(): string {
  const b = crypto.getRandomValues(new Uint8Array(32))
  let s = ''
  for (const byte of b) s += String.fromCharCode(byte)
  return btoa(s)
}

function getDeviceKey(): DeviceKey | null {
  try {
    const raw = localStorage.getItem(DEVICE_KEY_LS)
    return raw ? (JSON.parse(raw) as DeviceKey) : null
  } catch {
    return null
  }
}

function setDeviceKey(d: DeviceKey): void {
  localStorage.setItem(DEVICE_KEY_LS, JSON.stringify(d))
}

// One device key per computer, shared by every workspace on it. Replacing it
// would silently break frictionless unlock for all the other workspaces.
function deviceKeyForThisComputer(): DeviceKey {
  const existing = getDeviceKey()
  if (existing) return existing
  const fresh = { deviceId: crypto.randomUUID(), key: randomKeyString() }
  setDeviceKey(fresh)
  return fresh
}

/** Thrown when keys.json exists but can't be used — never treat that as "no vault". */
export class CorruptVaultError extends Error {}

// null = no vault yet. Throws CorruptVaultError if the file exists but is
// unreadable: silently treating that as "absent" would let setup overwrite the
// keys and make the existing map/conversations permanently undecryptable.
async function readKeys(): Promise<KeysFile | null> {
  const raw = await store.read(KEYS_PATH)
  if (!raw) return null
  let k: KeysFile
  try {
    k = JSON.parse(raw) as KeysFile
  } catch {
    throw new CorruptVaultError('keys.json is not valid JSON')
  }
  if (!k || typeof k.mkByPass !== 'string' || typeof k.mkByDevice !== 'object' || k.mkByDevice === null) {
    throw new CorruptVaultError('keys.json is missing required fields')
  }
  return k
}

async function writeKeys(k: KeysFile): Promise<void> {
  await store.write(KEYS_PATH, JSON.stringify(k))
}

export async function vaultStatus(): Promise<VaultStatus> {
  let keys: KeysFile | null
  try {
    keys = await readKeys()
  } catch (e) {
    if (e instanceof CorruptVaultError) return 'corrupt'
    throw e
  }
  if (!keys) return 'absent'
  const dk = getDeviceKey()
  if (dk && keys.mkByDevice[dk.deviceId]) return 'device-ready'
  return 'needs-passphrase'
}

/** First run: create a fresh vault protected by `passphrase`. Returns the master key. */
export async function createVault(passphrase: string): Promise<string> {
  // Defence in depth: never overwrite an existing keys file, readable or not.
  if (await store.read(KEYS_PATH)) throw new Error('A vault already exists here — refusing to overwrite its keys.')
  const masterKey = randomKeyString()
  const { deviceId, key: deviceKey } = deviceKeyForThisComputer()
  const keys: KeysFile = {
    v: 1,
    mkByPass: await encryptJSON(masterKey, passphrase), // passphrase → PBKDF2 (correct)
    mkByDevice: { [deviceId]: await encryptJSONWithKey(masterKey, deviceKey) }, // random key → raw
  }
  await writeKeys(keys)
  return masterKey
}

/** Frictionless open on a known device. Returns the master key, or null if this device isn't registered / the wrap is stale. */
export async function unlockWithDevice(): Promise<string | null> {
  const dk = getDeviceKey()
  const keys = await readKeys().catch(() => null)
  if (!dk || !keys) return null
  const wrapped = keys.mkByDevice[dk.deviceId]
  if (!wrapped) return null
  try {
    return await decryptKeyed<string>(wrapped, dk.key)
  } catch {
    return null
  }
}

/** Recovery / new device: unwrap with the passphrase, then register this device so next launch is frictionless. Throws on a wrong passphrase. */
export async function unlockWithPassphrase(passphrase: string): Promise<string> {
  const keys = await readKeys()
  if (!keys) throw new Error('No vault to unlock.')
  const masterKey = await decryptJSON<string>(keys.mkByPass, passphrase) // passphrase → PBKDF2; throws if wrong
  const { deviceId, key: deviceKey } = deviceKeyForThisComputer()
  keys.mkByDevice[deviceId] = await encryptJSONWithKey(masterKey, deviceKey)
  await writeKeys(keys)
  return masterKey
}

/** Encrypt the redaction map JSON at rest (raw master key — no PBKDF2 on this hot path). */
export async function saveMap(mapJSON: string, masterKey: string): Promise<void> {
  await store.write(MAP_PATH, await encryptJSONWithKey(mapJSON, masterKey))
}

/** Decrypt the stored map JSON, or null if none / unreadable. */
export async function loadMap(masterKey: string): Promise<string | null> {
  const blob = await store.read(MAP_PATH)
  if (!blob) return null
  try {
    return await decryptKeyed<string>(blob, masterKey)
  } catch {
    return null
  }
}

/** Encrypt the per-note conversation threads at rest (raw master key — no PBKDF2). */
export async function saveConversations(json: string, masterKey: string): Promise<void> {
  await store.write(CONVOS_PATH, await encryptJSONWithKey(json, masterKey))
}

/** Encrypt user prefs at rest — privacy tags hold the secret values themselves, so they get the master key too. */
export async function savePrefs(json: string, masterKey: string): Promise<void> {
  await store.write(PREFS_PATH, await encryptJSONWithKey(json, masterKey))
}

/** Decrypt stored prefs JSON, or null if none / unreadable. */
export async function loadPrefs(masterKey: string): Promise<string | null> {
  const blob = await store.read(PREFS_PATH)
  if (!blob) return null
  try {
    return await decryptKeyed<string>(blob, masterKey)
  } catch {
    return null
  }
}

/** Decrypt the stored conversations JSON, or null if none / unreadable. */
export async function loadConversations(masterKey: string): Promise<string | null> {
  const blob = await store.read(CONVOS_PATH)
  if (!blob) return null
  try {
    return await decryptKeyed<string>(blob, masterKey)
  } catch {
    return null
  }
}

/** Encrypt the accountability memory at rest (its text is already redacted; this protects structure + dates). */
export async function saveCommitments(json: string, masterKey: string): Promise<void> {
  await store.write(COMMITMENTS_PATH, await encryptJSONWithKey(json, masterKey))
}

/** Decrypt the stored accountability memory, or null if none / unreadable. */
export async function loadCommitments(masterKey: string): Promise<string | null> {
  const blob = await store.read(COMMITMENTS_PATH)
  if (!blob) return null
  try {
    return await decryptKeyed<string>(blob, masterKey)
  } catch {
    return null
  }
}
