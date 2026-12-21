// Workspaces — like a VS Code folder: one workspace = one folder of notes with
// its own .xcape/ (keys, redaction map, conversations, tags, commitments, goal).
// Nothing crosses between workspaces: the AI only ever sees the open one.
//
// The recent-workspaces list lives in localStorage and holds only names and
// folder paths — never goals or note text (those are in the encrypted .xcape/).

import { BaseDirectory, exists as fsExists } from '@tauri-apps/plugin-fs'
import { invoke } from '@tauri-apps/api/core'
import {
  TauriFileStore,
  LocalFileStore,
  LEGACY_ROOT,
  LEGACY_FILES_KEY,
  LEGACY_FOLDERS_KEY,
  isTauri,
  setStore,
} from './store.ts'
import type { FileStore } from './store.ts'

export type Workspace = {
  id: string
  name: string
  /** legacy = the original single vault; folder = a folder on disk; browser = localStorage (web dev build). */
  kind: 'legacy' | 'folder' | 'browser'
  /** Absolute folder path (kind 'folder'). */
  path?: string
  lastOpened: string
}

const LIST_KEY = 'xcape.workspaces.v1'
const LAST_KEY = 'xcape.workspace.last.v1'
const LEGACY_ID = 'legacy'

function read(): Workspace[] {
  try {
    const v = JSON.parse(localStorage.getItem(LIST_KEY) || '[]') as Workspace[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function write(list: Workspace[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list))
}

/** Recent workspaces, most recently opened first. */
export function listWorkspaces(): Workspace[] {
  return read().sort((a, b) => b.lastOpened.localeCompare(a.lastOpened))
}

/**
 * The original single vault predates workspaces. If it holds anything, list it
 * as "Xcape vault" so existing notes, keys and conversations stay reachable.
 */
export async function adoptLegacyVault(): Promise<void> {
  const present = isTauri()
    ? await fsExists(LEGACY_ROOT, { baseDir: BaseDirectory.AppLocalData }).catch(() => false)
    : localStorage.getItem(LEGACY_FILES_KEY) !== null
  // Read the list only AFTER the await, so two overlapping calls can't both add it.
  const list = read()
  if (!present || list.some((w) => w.kind === 'legacy')) return
  write([...list, { id: LEGACY_ID, name: 'Xcape vault', kind: 'legacy', lastOpened: new Date(0).toISOString() }])
  // It was the only vault, so it was also the last one open.
  if (!localStorage.getItem(LAST_KEY)) localStorage.setItem(LAST_KEY, LEGACY_ID)
}

/** Is the workspace's folder still there and still allowed? */
export async function reachable(ws: Workspace): Promise<boolean> {
  if (ws.kind !== 'folder' || !ws.path) return true
  try {
    if (!(await fsExists(ws.path))) return false
    // Grants from before this fix lack the workspace's own .xcape/ folder
    // (dot-folders need an explicit grant on Linux/macOS). Rust only adds it
    // for a folder the user already picked.
    await invoke('allow_workspace_data', { path: ws.path })
    return true
  } catch {
    return false // outside the remembered scope: the user must pick it again
  }
}

/** The workspace that was open last time, if it's still listed. */
export function lastWorkspace(): Workspace | null {
  const id = localStorage.getItem(LAST_KEY)
  return read().find((w) => w.id === id) ?? null
}

function storeFor(ws: Workspace): FileStore {
  if (ws.kind === 'legacy') {
    return isTauri()
      ? new TauriFileStore(LEGACY_ROOT, true)
      : new LocalFileStore(LEGACY_FILES_KEY, LEGACY_FOLDERS_KEY, true)
  }
  if (ws.kind === 'folder' && ws.path) return new TauriFileStore(ws.path)
  return new LocalFileStore(`xcape.ws.${ws.id}.files`, `xcape.ws.${ws.id}.folders`)
}

/** Make `ws` the open workspace: point all storage at it and mark it recent. */
export function activateWorkspace(ws: Workspace): Workspace {
  const now = { ...ws, lastOpened: new Date().toISOString() }
  write([...read().filter((w) => w.id !== ws.id), now])
  localStorage.setItem(LAST_KEY, ws.id)
  setStore(storeFor(now))
  return now
}

/** Close the open workspace (back to the start screen next launch too). */
export function clearLastWorkspace(): void {
  localStorage.removeItem(LAST_KEY)
}

/** Remove from the recent list only. The folder and its files are untouched. */
export function forgetWorkspace(id: string): void {
  write(read().filter((w) => w.id !== id))
  if (localStorage.getItem(LAST_KEY) === id) localStorage.removeItem(LAST_KEY)
}

const baseName = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p

/**
 * Native folder picker, run on the Rust side (pick_workspace_folder): it
 * refuses folders that are too broad (a drive root, your home folder or
 * anything containing it) BEFORE granting access, then adds the folder to
 * Xcape's file-access scope; persisted-scope remembers it across restarts.
 * Returns null if cancelled; throws with a readable message if refused.
 */
export async function pickFolder(title: string): Promise<string | null> {
  try {
    return await invoke<string | null>('pick_workspace_folder', { title })
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : e instanceof Error ? e.message : String(e))
  }
}

/** A workspace for a folder on disk (reuses the entry if it's already listed). */
export function folderWorkspace(path: string): Workspace {
  const existing = read().find((w) => w.kind === 'folder' && w.path === path)
  return existing ?? { id: crypto.randomUUID(), name: baseName(path), kind: 'folder', path, lastOpened: '' }
}

/** Web dev build: a workspace stored in localStorage under its own keys. */
export function browserWorkspace(name: string): Workspace {
  return { id: crypto.randomUUID(), name, kind: 'browser', lastOpened: '' }
}
