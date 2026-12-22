// Note storage, behind one FileStore interface. One store = one WORKSPACE:
//   - TauriFileStore: real .md files in a folder on disk — the folder the user
//     opened as a workspace (or the original $APPLOCALDATA/xcape-vault).
//   - LocalFileStore: localStorage, one key set per workspace — used in the
//     plain-web dev build.
// The UI is identical against either. `store` below is the OPEN workspace's
// store; workspaces.ts swaps it with setStore() when the user switches.
// All methods are async so the two are interchangeable.

export interface FileStore {
  /** All note paths, e.g. "startup/plan.md". */
  list(): Promise<string[]>
  /** Folder paths that exist (incl. empty ones), e.g. "clients/acme". */
  folders(): Promise<string[]>
  read(path: string): Promise<string>
  write(path: string, content: string): Promise<void>
  create(path: string, content?: string): Promise<void>
  copy(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  mkdir(path: string): Promise<void>
  removeFolder(path: string): Promise<void>
  renameFolder(from: string, to: string): Promise<void>
  /** Absolute on-disk path (Tauri), or null when there isn't one (web/localStorage). */
  absolutePath(path: string): Promise<string | null>
  /** Names of the files directly inside `dir` (any type, dot-folders allowed); [] if it doesn't exist. */
  filesIn(dir: string): Promise<string[]>
  /** False if the last list() skipped a folder (unreadable or nested too deep). */
  listWasComplete(): boolean
}

type Vault = Record<string, string>

import { SEED } from './seed.ts'

// localStorage keys of the original single vault — kept as the "Xcape vault"
// workspace so nothing already written there is lost.
export const LEGACY_FILES_KEY = 'xcape.vault.v1'
export const LEGACY_FOLDERS_KEY = 'xcape.folders.v1'

function load(key: string, seed: boolean): Vault {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) {
      const first = seed ? { ...SEED } : {}
      localStorage.setItem(key, JSON.stringify(first))
      return first
    }
    return JSON.parse(raw) as Vault
  } catch {
    return seed ? { ...SEED } : {}
  }
}

function persist(key: string, v: Vault): void {
  localStorage.setItem(key, JSON.stringify(v))
}

// Empty folders have no file to imply them, so track them explicitly.
function loadFolders(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]') as string[]
  } catch {
    return []
  }
}
function persistFolders(key: string, f: string[]): void {
  localStorage.setItem(key, JSON.stringify([...new Set(f)].sort()))
}

// ---------------------------------------------------------------------------
// Tauri: real .md files on disk, the user owns them (Obsidian-style). A store is
// rooted at a workspace folder. The fs scope only allows the original
// $APPLOCALDATA/xcape-vault plus folders the user picked in the native dialog.
// ---------------------------------------------------------------------------

import {
  BaseDirectory,
  readTextFile,
  writeTextFile,
  readDir,
  mkdir,
  remove as fsRemove,
  rename as fsRename,
  exists as fsExists,
} from '@tauri-apps/plugin-fs'
import { appLocalDataDir, join } from '@tauri-apps/api/path'

/** Folder name of the original vault inside $APPLOCALDATA. */
export const LEGACY_ROOT = 'xcape-vault'

// Never descend into these: a workspace may be a code project, and walking
// dependency/build folders would be slow and pointless (they hold no notes).
const SKIP_DIRS = new Set(['node_modules', 'target', 'dist', 'build', 'vendor', '__pycache__', 'venv'])
const MAX_DEPTH = 8

function dirOf(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}

export class TauriFileStore implements FileStore {
  private seeded = false
  private readonly opts: { baseDir?: BaseDirectory }
  private readonly renameOpts: { oldPathBaseDir?: BaseDirectory; newPathBaseDir?: BaseDirectory }

  /**
   * `root` is an absolute folder path, or (legacy) a folder name inside
   * $APPLOCALDATA (`legacy`), which also gets the welcome notes when brand-new.
   */
  private readonly root: string
  private readonly legacy: boolean

  constructor(root: string, legacy = false) {
    this.root = root
    this.legacy = legacy
    this.opts = legacy ? { baseDir: BaseDirectory.AppLocalData } : {}
    this.renameOpts = legacy
      ? { oldPathBaseDir: BaseDirectory.AppLocalData, newPathBaseDir: BaseDirectory.AppLocalData }
      : {}
  }

  private at(rel: string): string {
    return rel ? `${this.root}/${rel}` : this.root
  }

  private async ensureRoot(): Promise<void> {
    if (await fsExists(this.root, this.opts)) return
    await mkdir(this.root, { ...this.opts, recursive: true })
    // Only the original vault starts with the welcome notes; a new workspace
    // starts from its goal (see App.tsx).
    if (this.legacy && !this.seeded) {
      this.seeded = true
      for (const [path, content] of Object.entries(SEED)) {
        await this.writeInternal(path, content)
      }
    }
  }

  private async ensureDir(sub: string): Promise<void> {
    await mkdir(this.at(sub), { ...this.opts, recursive: true }).catch(() => {})
  }

  private async writeInternal(path: string, content: string): Promise<void> {
    await this.ensureDir(dirOf(path))
    await writeTextFile(this.at(path), content, this.opts)
  }

  private complete = true
  listWasComplete(): boolean {
    return this.complete
  }

  private async walk(rel: string, depth: number, files: string[], dirs: string[]): Promise<void> {
    if (depth > MAX_DEPTH) {
      this.complete = false
      return
    }
    let entries
    try {
      entries = await readDir(this.at(rel), this.opts)
    } catch {
      this.complete = false
      return // unreadable subfolder: skip it, don't fail the whole tree
    }
    for (const e of entries) {
      const child = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory) {
        // hide .xcape, .git and other dotfolders, and dependency/build folders
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue
        dirs.push(child)
        await this.walk(child, depth + 1, files, dirs)
      } else if (e.name.endsWith('.md')) files.push(child)
    }
  }

  async list(): Promise<string[]> {
    await this.ensureRoot()
    const files: string[] = []
    this.complete = true
    await this.walk('', 0, files, [])
    return files.sort()
  }
  async folders(): Promise<string[]> {
    await this.ensureRoot()
    const dirs: string[] = []
    await this.walk('', 0, [], dirs)
    return dirs.sort()
  }
  async read(path: string): Promise<string> {
    return (await fsExists(this.at(path), this.opts)) ? readTextFile(this.at(path), this.opts) : ''
  }
  async write(path: string, content: string): Promise<void> {
    await this.writeInternal(path, content)
  }
  async create(path: string, content = ''): Promise<void> {
    if (await fsExists(this.at(path), this.opts)) throw new Error(`"${path}" already exists`)
    await this.writeInternal(path, content)
  }
  async copy(from: string, to: string): Promise<void> {
    if (await fsExists(this.at(to), this.opts)) throw new Error(`"${to}" already exists`)
    await this.writeInternal(to, await this.read(from))
  }
  async remove(path: string): Promise<void> {
    await fsRemove(this.at(path), this.opts) // surface real failures to the caller
  }
  async rename(from: string, to: string): Promise<void> {
    if (await fsExists(this.at(to), this.opts)) throw new Error(`"${to}" already exists`)
    await this.ensureDir(dirOf(to))
    await fsRename(this.at(from), this.at(to), this.renameOpts)
  }
  async mkdir(path: string): Promise<void> {
    await mkdir(this.at(path), { ...this.opts, recursive: true }).catch(() => {})
  }
  async removeFolder(path: string): Promise<void> {
    await fsRemove(this.at(path), { ...this.opts, recursive: true }) // surface real failures
  }
  async renameFolder(from: string, to: string): Promise<void> {
    if (await fsExists(this.at(to), this.opts)) throw new Error(`"${to}" already exists`)
    await this.ensureDir(dirOf(to))
    await fsRename(this.at(from), this.at(to), this.renameOpts)
  }
  async filesIn(dir: string): Promise<string[]> {
    try {
      return (await readDir(this.at(dir), this.opts)).filter((e) => e.isFile).map((e) => e.name)
    } catch {
      return [] // no such folder yet
    }
  }
  async absolutePath(path: string): Promise<string | null> {
    return this.legacy ? join(await appLocalDataDir(), this.root, path) : join(this.root, path)
  }
}

export class LocalFileStore implements FileStore {
  private readonly filesKey: string
  private readonly foldersKey: string
  private readonly seed: boolean

  constructor(filesKey: string, foldersKey: string, seed = false) {
    this.filesKey = filesKey
    this.foldersKey = foldersKey
    this.seed = seed
  }
  private load(): Vault {
    return load(this.filesKey, this.seed)
  }
  private persist(v: Vault): void {
    persist(this.filesKey, v)
  }
  async list(): Promise<string[]> {
    // hide .xcape (keys/map) and other dotfiles from the note tree
    return Object.keys(this.load())
      .filter((k) => !k.split('/').some((s) => s.startsWith('.')))
      .sort()
  }
  async folders(): Promise<string[]> {
    return loadFolders(this.foldersKey)
  }
  async read(path: string): Promise<string> {
    return this.load()[path] ?? ''
  }
  async write(path: string, content: string): Promise<void> {
    const v = this.load()
    v[path] = content
    this.persist(v)
  }
  async create(path: string, content = ''): Promise<void> {
    const v = this.load()
    if (v[path] !== undefined) throw new Error(`"${path}" already exists`)
    v[path] = content
    this.persist(v)
  }
  async copy(from: string, to: string): Promise<void> {
    const v = this.load()
    if (v[from] === undefined) return
    if (v[to] !== undefined) throw new Error(`"${to}" already exists`)
    v[to] = v[from]
    this.persist(v)
  }
  async remove(path: string): Promise<void> {
    const v = this.load()
    delete v[path]
    this.persist(v)
  }
  async rename(from: string, to: string): Promise<void> {
    const v = this.load()
    if (v[from] === undefined) return
    if (v[to] !== undefined) throw new Error(`"${to}" already exists`)
    v[to] = v[from]
    delete v[from]
    this.persist(v)
  }
  async mkdir(path: string): Promise<void> {
    persistFolders(this.foldersKey, [...loadFolders(this.foldersKey), path])
  }
  async removeFolder(path: string): Promise<void> {
    const pre = path + '/'
    const v = this.load()
    for (const k of Object.keys(v)) if (k === path || k.startsWith(pre)) delete v[k]
    this.persist(v)
    persistFolders(
      this.foldersKey,
      loadFolders(this.foldersKey).filter((d) => d !== path && !d.startsWith(pre)),
    )
  }
  async renameFolder(from: string, to: string): Promise<void> {
    const pre = from + '/'
    const map = (k: string) => (k === from || k.startsWith(pre) ? to + k.slice(from.length) : k)
    const v = this.load()
    for (const k of Object.keys(v)) {
      if (k === from || k.startsWith(pre)) {
        v[map(k)] = v[k]
        delete v[k]
      }
    }
    this.persist(v)
    persistFolders(this.foldersKey, [...loadFolders(this.foldersKey).map(map), to])
  }
  listWasComplete(): boolean {
    return true
  }
  async filesIn(dir: string): Promise<string[]> {
    const pre = dir + '/'
    return Object.keys(this.load())
      .filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'))
      .map((k) => k.slice(pre.length))
  }
  async absolutePath(): Promise<string | null> {
    return null
  }
}

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/**
 * The OPEN workspace's store. An ES-module live binding: every importer
 * (App, vaultKeys) sees the new value after setStore(). Starts on the
 * original vault until workspaces.ts opens one.
 */
export let store: FileStore = isTauri()
  ? new TauriFileStore(LEGACY_ROOT, true)
  : new LocalFileStore(LEGACY_FILES_KEY, LEGACY_FOLDERS_KEY, true)

export function setStore(s: FileStore): void {
  store = s
}
