// Wrapped-key envelope — the local half of the zero-knowledge design.
//
// Each workspace has a random MASTER KEY that encrypts its map, conversations,
// prefs and commitments at rest. It is wrapped two ways:
//   1. by a DEVICE KEY — random, stored on this machine (localStorage for now;
//      OS keychain later). Lets this computer open the workspace with no prompt.
//   2. by the ACCOUNT KEY — one random key per user, shared by all their
//      workspaces. Workspaces never ask for a passphrase.
//
// The passphrase belongs to the ACCOUNT (set once, in settings): it wraps the
// account key, and that wrapped copy is also stored in each workspace so the
// passphrase alone opens any of them on a new computer. The (future) VPS only
// ever holds passphrase-wrapped keys — zero-knowledge. Nothing here talks to a
// server yet; it is all local.
//
// Older workspaces (v1) were wrapped by their own passphrase and still open
// with it.
//
// Crypto primitives come from the engine (AES-256-GCM, PBKDF2-600k).

import { encryptJSON, decryptJSON, encryptJSONWithKey, decryptJSONWithKey } from '@engine'
import { store } from './store.ts'
import { attachmentPath, ATT_DIR, unusedAttachmentFiles } from './attachments.ts'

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
const ACCOUNT_LS = 'xcape.account.v1'

type KeysFile = {
  v: 1 | 2
  /** v1: master key wrapped by this workspace's own passphrase. */
  mkByPass?: string
  /** v2: master key wrapped by the account key. */
  mkByAccount?: string
  /** v2: the account key wrapped by the account passphrase (recovery copy), once one is set. */
  akByPass?: string
  /** master key wrapped by each registered device's key, keyed by deviceId. */
  mkByDevice: Record<string, string>
}

/** The account key on this computer: wrapped by the device key, and by the passphrase once set. */
type Account = { byDevice: string; byPass?: string }

type DeviceKey = { deviceId: string; key: string }

export type VaultStatus = 'absent' | 'device-ready' | 'account-ready' | 'needs-passphrase' | 'corrupt'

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

function getAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_LS)
    return raw ? (JSON.parse(raw) as Account) : null
  } catch {
    return null
  }
}

function setAccount(a: Account): void {
  localStorage.setItem(ACCOUNT_LS, JSON.stringify(a))
}

/** The account key, or null if this computer has none yet (or it can't be opened). */
async function accountKey(): Promise<string | null> {
  const a = getAccount()
  const dk = getDeviceKey()
  if (!a || !dk) return null
  try {
    return await decryptKeyed<string>(a.byDevice, dk.key)
  } catch {
    return null
  }
}

async function ensureAccountKey(): Promise<string> {
  const existing = await accountKey()
  if (existing) return existing
  if (getAccount()) throw new Error('This computer’s account key can’t be opened.') // never replace it silently
  const ak = randomKeyString()
  setAccount({ byDevice: await encryptJSONWithKey(ak, deviceKeyForThisComputer().key) })
  return ak
}

/** Whether the account has a recovery passphrase yet. */
export function accountHasPassphrase(): boolean {
  return !!getAccount()?.byPass
}

/**
 * Set (or change) the account passphrase. It wraps the account key; the open
 * workspace gets the new recovery copy now, the others the next time they open.
 */
export async function setAccountPassphrase(passphrase: string): Promise<void> {
  const ak = await ensureAccountKey()
  const a = getAccount()!
  setAccount({ ...a, byPass: await encryptJSON(ak, passphrase) })
  await syncRecoveryCopy()
}

/** Keep this workspace's copy of the passphrase-wrapped account key current. */
export async function syncRecoveryCopy(): Promise<void> {
  const byPass = getAccount()?.byPass
  const keys = await readKeys().catch(() => null)
  if (!byPass || !keys || !keys.mkByAccount || keys.akByPass === byPass) return
  await writeKeys({ ...keys, akByPass: byPass })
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
  if (
    !k ||
    (typeof k.mkByPass !== 'string' && typeof k.mkByAccount !== 'string') ||
    typeof k.mkByDevice !== 'object' ||
    k.mkByDevice === null
  ) {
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
  if (keys.mkByAccount && (await accountKey())) return 'account-ready'
  return 'needs-passphrase'
}

/** New workspace: a fresh master key, wrapped by this computer and the account — no prompt. */
export async function createVault(): Promise<string> {
  // Defence in depth: never overwrite an existing keys file, readable or not.
  if (await store.read(KEYS_PATH)) throw new Error('A vault already exists here — refusing to overwrite its keys.')
  const masterKey = randomKeyString()
  const ak = await ensureAccountKey()
  const { deviceId, key: deviceKey } = deviceKeyForThisComputer()
  const byPass = getAccount()?.byPass
  const keys: KeysFile = {
    v: 2,
    mkByAccount: await encryptJSONWithKey(masterKey, ak),
    ...(byPass ? { akByPass: byPass } : {}),
    mkByDevice: { [deviceId]: await encryptJSONWithKey(masterKey, deviceKey) }, // random key → raw
  }
  await writeKeys(keys)
  return masterKey
}

/** This computer has the account key but isn't registered on the workspace yet. */
export async function unlockWithAccount(): Promise<string | null> {
  const keys = await readKeys().catch(() => null)
  const ak = await accountKey()
  if (!keys?.mkByAccount || !ak) return null
  try {
    const masterKey = await decryptKeyed<string>(keys.mkByAccount, ak)
    await registerDevice(keys, masterKey)
    return masterKey
  } catch {
    return null
  }
}

async function registerDevice(keys: KeysFile, masterKey: string): Promise<void> {
  const { deviceId, key: deviceKey } = deviceKeyForThisComputer()
  keys.mkByDevice[deviceId] = await encryptJSONWithKey(masterKey, deviceKey)
  await writeKeys(keys)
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

/**
 * New computer: the account passphrase (or, for an older workspace, its own
 * passphrase) opens it, and this computer is registered so it never asks
 * again. Throws on a wrong passphrase.
 */
export async function unlockWithPassphrase(passphrase: string): Promise<string> {
  const keys = await readKeys()
  if (!keys) throw new Error('No vault to unlock.')
  let masterKey: string
  if (keys.mkByAccount) {
    if (!keys.akByPass) throw new Error('No account passphrase was set when this workspace was last used.')
    const ak = await decryptJSON<string>(keys.akByPass, passphrase) // PBKDF2; throws if wrong
    masterKey = await decryptKeyed<string>(keys.mkByAccount, ak)
    // Adopt the account on this computer if it doesn't have one yet.
    if (!getAccount()) setAccount({ byDevice: await encryptJSONWithKey(ak, deviceKeyForThisComputer().key), byPass: keys.akByPass })
  } else {
    masterKey = await decryptJSON<string>(keys.mkByPass!, passphrase) // v1: the workspace's own passphrase
  }
  await registerDevice(keys, masterKey)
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

/** Store a captured image (a data: URL) encrypted with the workspace master key. */
export async function saveAttachment(id: string, dataUrl: string, masterKey: string): Promise<void> {
  await store.write(attachmentPath(id), await encryptJSONWithKey(dataUrl, masterKey))
}

/**
 * Delete stored images that no note refers to any more (removed from a note, or
 * the note was deleted), so "delete" means gone. With `only`, just those ids are
 * candidates (the images of notes being deleted now; an undo elsewhere can't
 * need them). If any note can't be read, nothing is deleted. Returns how many
 * were removed.
 */
export async function sweepAttachments(only?: ReadonlySet<string>): Promise<number> {
  const files = (await store.filesIn(ATT_DIR)).filter((f) => !only || only.has(f.replace(/\.enc$/, '')))
  if (!files.length) return 0
  let notes: string[]
  try {
    const list = await store.list()
    if (!store.listWasComplete()) return 0 // a folder couldn't be read: its notes may use these
    notes = await Promise.all(list.map((p) => store.read(p)))
  } catch {
    return 0 // can't be sure what's still used: keep everything
  }
  let removed = 0
  for (const f of unusedAttachmentFiles(files, notes)) {
    try {
      await store.remove(`${ATT_DIR}/${f}`)
      removed++
    } catch {
      /* try again next time */
    }
  }
  return removed
}

/** Decrypt a stored image back to its data: URL, or null if missing / unreadable. */
export async function loadAttachment(id: string, masterKey: string): Promise<string | null> {
  const blob = await store.read(attachmentPath(id))
  if (!blob) return null
  try {
    return await decryptKeyed<string>(blob, masterKey)
  } catch {
    return null
  }
}
