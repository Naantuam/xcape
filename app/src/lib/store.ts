// Note storage, behind one FileStore interface:
//   - TauriFileStore: real .md files on disk ($APPLOCALDATA/xcape-vault), the
//     Obsidian-compatible goal — used in the desktop app.
//   - LocalFileStore: localStorage — used in the plain-web dev build.
// The UI is identical against either; the factory at the bottom picks by env.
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
}

type Vault = Record<string, string>

import { SEED } from './seed.ts'

const KEY = 'xcape.vault.v1'


function load(): Vault {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      localStorage.setItem(KEY, JSON.stringify(SEED))
      return { ...SEED }
    }
    return JSON.parse(raw) as Vault
  } catch {
    return { ...SEED }
  }
}

function persist(v: Vault): void {
  localStorage.setItem(KEY, JSON.stringify(v))
}

// Empty folders have no file to imply them, so track them explicitly.
const FKEY = 'xcape.folders.v1'
function loadFolders(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FKEY) || '[]') as string[]
  } catch {
    return []
  }
}
function persistFolders(f: string[]): void {
  localStorage.setItem(FKEY, JSON.stringify([...new Set(f)].sort()))
}

// ---------------------------------------------------------------------------
// Tauri: real .md files on disk under $APPLOCALDATA/xcape-vault (Obsidian-style,
// the user owns the files). Scoped in src-tauri/capabilities/default.json.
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

const ROOT = 'xcape-vault'
const FS = { baseDir: BaseDirectory.AppLocalData } as const
// rename() uses a different options shape than the single-path fs calls.
const FS_RENAME = {
  oldPathBaseDir: BaseDirectory.AppLocalData,
  newPathBaseDir: BaseDirectory.AppLocalData,
} as const

function dirOf(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}

export class TauriFileStore implements FileStore {
  private seeded = false

  private async ensureRoot(): Promise<void> {
    if (await fsExists(ROOT, FS)) return
    await mkdir(ROOT, { ...FS, recursive: true })
    if (!this.seeded) {
      this.seeded = true
      for (const [path, content] of Object.entries(SEED)) {
        await this.writeInternal(path, content)
      }
    }
  }

  private async ensureDir(sub: string): Promise<void> {
    const target = sub ? `${ROOT}/${sub}` : ROOT
    await mkdir(target, { ...FS, recursive: true }).catch(() => {})
  }

  private async writeInternal(path: string, content: string): Promise<void> {
    await this.ensureDir(dirOf(path))
    await writeTextFile(`${ROOT}/${path}`, content, FS)
  }

  private async walk(dir: string, prefix: string, files: string[], dirs: string[]): Promise<void> {
    const entries = await readDir(dir, FS)
    for (const e of entries) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name
      if (e.isDirectory) {
        if (e.name.startsWith('.')) continue // hide .xcape and other dotfolders
        dirs.push(rel)
        await this.walk(`${dir}/${e.name}`, rel, files, dirs)
      } else if (e.name.endsWith('.md')) files.push(rel)
    }
  }

  async list(): Promise<string[]> {
    await this.ensureRoot()
    const files: string[] = []
    await this.walk(ROOT, '', files, [])
    return files.sort()
  }
  async folders(): Promise<string[]> {
    await this.ensureRoot()
    const dirs: string[] = []
    await this.walk(ROOT, '', [], dirs)
    return dirs.sort()
  }
  async read(path: string): Promise<string> {
    return (await fsExists(`${ROOT}/${path}`, FS)) ? readTextFile(`${ROOT}/${path}`, FS) : ''
  }
  async write(path: string, content: string): Promise<void> {
    await this.writeInternal(path, content)
  }
  async create(path: string, content = ''): Promise<void> {
    if (await fsExists(`${ROOT}/${path}`, FS)) throw new Error(`"${path}" already exists`)
    await this.writeInternal(path, content)
  }
  async copy(from: string, to: string): Promise<void> {
    if (await fsExists(`${ROOT}/${to}`, FS)) throw new Error(`"${to}" already exists`)
    await this.writeInternal(to, await this.read(from))
  }
  async remove(path: string): Promise<void> {
    await fsRemove(`${ROOT}/${path}`, FS) // surface real failures to the caller
  }
  async rename(from: string, to: string): Promise<void> {
    if (await fsExists(`${ROOT}/${to}`, FS)) throw new Error(`"${to}" already exists`)
    await this.ensureDir(dirOf(to))
    await fsRename(`${ROOT}/${from}`, `${ROOT}/${to}`, FS_RENAME)
  }
  async mkdir(path: string): Promise<void> {
    await mkdir(`${ROOT}/${path}`, { ...FS, recursive: true }).catch(() => {})
  }
  async removeFolder(path: string): Promise<void> {
    await fsRemove(`${ROOT}/${path}`, { ...FS, recursive: true }) // surface real failures
  }
  async renameFolder(from: string, to: string): Promise<void> {
    if (await fsExists(`${ROOT}/${to}`, FS)) throw new Error(`"${to}" already exists`)
    await this.ensureDir(dirOf(to))
    await fsRename(`${ROOT}/${from}`, `${ROOT}/${to}`, FS_RENAME)
  }
  async absolutePath(path: string): Promise<string | null> {
    return join(await appLocalDataDir(), ROOT, path)
  }
}

export class LocalFileStore implements FileStore {
  async list(): Promise<string[]> {
    // hide .xcape (keys/map) and other dotfiles from the note tree
    return Object.keys(load())
      .filter((k) => !k.split('/').some((s) => s.startsWith('.')))
      .sort()
  }
  async folders(): Promise<string[]> {
    return loadFolders()
  }
  async read(path: string): Promise<string> {
    return load()[path] ?? ''
  }
  async write(path: string, content: string): Promise<void> {
    const v = load()
    v[path] = content
    persist(v)
  }
  async create(path: string, content = ''): Promise<void> {
    const v = load()
    if (v[path] !== undefined) throw new Error(`"${path}" already exists`)
    v[path] = content
    persist(v)
  }
  async copy(from: string, to: string): Promise<void> {
    const v = load()
    if (v[from] === undefined) return
    if (v[to] !== undefined) throw new Error(`"${to}" already exists`)
    v[to] = v[from]
    persist(v)
  }
  async remove(path: string): Promise<void> {
    const v = load()
    delete v[path]
    persist(v)
  }
  async rename(from: string, to: string): Promise<void> {
    const v = load()
    if (v[from] === undefined) return
    if (v[to] !== undefined) throw new Error(`"${to}" already exists`)
    v[to] = v[from]
    delete v[from]
    persist(v)
  }
  async mkdir(path: string): Promise<void> {
    persistFolders([...loadFolders(), path])
  }
  async removeFolder(path: string): Promise<void> {
    const pre = path + '/'
    const v = load()
    for (const k of Object.keys(v)) if (k === path || k.startsWith(pre)) delete v[k]
    persist(v)
    persistFolders(loadFolders().filter((d) => d !== path && !d.startsWith(pre)))
  }
  async renameFolder(from: string, to: string): Promise<void> {
    const pre = from + '/'
    const map = (k: string) => (k === from || k.startsWith(pre) ? to + k.slice(from.length) : k)
    const v = load()
    for (const k of Object.keys(v)) {
      if (k === from || k.startsWith(pre)) {
        v[map(k)] = v[k]
        delete v[k]
      }
    }
    persist(v)
    persistFolders([...loadFolders().map(map), to])
  }
  async absolutePath(): Promise<string | null> {
    return null
  }
}

// Real files on disk inside Tauri; localStorage in the plain-web dev build.
export const store: FileStore =
  '__TAURI_INTERNALS__' in window ? new TauriFileStore() : new LocalFileStore()
