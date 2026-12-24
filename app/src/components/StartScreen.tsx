import { useEffect, useState } from 'react'
import { GlowIcon } from './GlowIcon.tsx'
import { Helmet, SpaceBackdrop } from './SpaceArt.tsx'
import { isTauri } from '../lib/store.ts'
import {
  listWorkspaces,
  pickFolder,
  folderWorkspace,
  browserWorkspace,
  forgetWorkspace,
  reachable,
} from '../lib/workspaces.ts'
import { forgetReminders } from '../lib/reminders.ts'
import type { Workspace } from '../lib/workspaces.ts'

/** Shown when no workspace is open: recent workspaces, new, open folder. */
export function StartScreen({
  onOpen,
  notice,
  back,
  onIntro,
}: {
  onOpen: (ws: Workspace) => void
  notice?: string
  /** The workspace just left: a Back button (and Esc) returns to it. */
  back?: Workspace | null
  /** Replay the Dream Slides (the first-run introduction). */
  onIntro?: () => void
}) {
  const [recent, setRecent] = useState(listWorkspaces)
  const [error, setError] = useState(notice ?? '')
  const [naming, setNaming] = useState(false) // web build: name a new workspace
  const [name, setName] = useState('')
  const desktop = isTauri()

  async function open(ws: Workspace) {
    if (!(await reachable(ws))) {
      setError(`Can't open “${ws.name}”. The folder was moved or deleted, or Xcape lost access to it. Use Open folder to pick it again.`)
      return
    }
    onOpen(ws)
  }

  async function fromFolder(title: string) {
    setError('')
    try {
      const path = await pickFolder(title)
      if (path) onOpen(folderWorkspace(path))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function createBrowser() {
    const n = name.trim()
    if (!n) return
    onOpen(browserWorkspace(n))
  }

  // Esc goes back too, unless the user is typing a new workspace name.
  useEffect(() => {
    if (!back || naming) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void open(back)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function forget(id: string) {
    forgetWorkspace(id)
    forgetReminders(id)
    setRecent(listWorkspaces())
  }

  return (
    <div className="relative flex h-screen items-start justify-center overflow-y-auto p-6">
      <SpaceBackdrop />
      {back && (
        <button
          onClick={() => void open(back)}
          title={`Back to ${back.name} (Esc)`}
          aria-label={`Back to ${back.name}`}
          className="absolute left-4 top-4 z-10 flex max-w-[16rem] items-center gap-2 rounded-lg border border-edge bg-panel/80 px-3 py-1.5 text-sm text-moon transition hover:border-brand-edge hover:text-suit"
        >
          <GlowIcon name="back" size={16} />
          <span className="truncate">Back to {back.name}</span>
        </button>
      )}
      <div className="relative my-auto w-full max-w-xl">
        <div className="flex flex-col items-center text-center">
          <Helmet size={84} className="drop-shadow-[0_6px_24px_rgba(91,140,240,0.25)]" />
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-suit">Xcape</h1>
          <p className="mt-2 text-sm text-faint">Plan toward a goal with AI. Your real names and details never leave this computer.</p>
          {onIntro && (
            <button onClick={onIntro} className="mt-2 text-xs text-brand underline-offset-2 hover:underline">
              What is Xcape? Play the Dream Slides
            </button>
          )}
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => (desktop ? void fromFolder('Choose or create an empty folder for the new workspace') : setNaming(true))}
            className="rounded-xl border border-brand-edge bg-brand-dim px-4 py-3 text-left transition hover:bg-brand-dim/70"
          >
            <div className="text-sm font-semibold text-brand">New workspace</div>
            <div className="mt-0.5 text-xs text-moon">Start from an idea. {desktop ? 'Pick an empty folder for it.' : ''}</div>
          </button>
          {desktop ? (
            <button
              onClick={() => void fromFolder('Open a folder as a workspace')}
              className="rounded-xl border border-edge bg-panel px-4 py-3 text-left transition hover:border-edge-strong"
            >
              <div className="text-sm font-semibold text-suit">Open folder…</div>
              <div className="mt-0.5 text-xs text-faint">An existing workspace, or any folder of notes.</div>
            </button>
          ) : (
            <div className="rounded-xl border border-edge bg-panel px-4 py-3 text-xs text-faint">
              Browser preview: workspaces are kept in this browser. The desktop app uses real folders.
            </div>
          )}
        </div>

        {naming && (
          <div className="mt-3 flex gap-2">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') createBrowser()
                if (e.key === 'Escape') setNaming(false)
              }}
              placeholder="Workspace name, e.g. Client website"
              className="flex-1 rounded-lg border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
            />
            <button
              onClick={createBrowser}
              disabled={!name.trim()}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-void hover:bg-brand/90 disabled:opacity-40"
            >
              Create
            </button>
          </div>
        )}

        {error && <p className="mt-3 rounded-lg border border-danger/40 bg-danger-dim px-3 py-2 text-xs text-danger">{error}</p>}

        {recent.length > 0 && (
          <div className="mt-8">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Recent</h2>
            <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-panel/80">
              {recent.map((w) => (
                <li key={w.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-raised">
                  <button onClick={() => void open(w)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-sm text-suit">{w.name}</div>
                    <div className="truncate text-xs text-faint">
                      {w.kind === 'folder' ? w.path : w.kind === 'legacy' ? 'Your original Xcape vault' : 'Stored in this browser'}
                    </div>
                  </button>
                  <button
                    onClick={() => forget(w.id)}
                    title="Remove from this list (the files stay where they are)"
                    className="shrink-0 text-xs text-faint opacity-0 transition hover:text-suit group-hover:opacity-100"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
