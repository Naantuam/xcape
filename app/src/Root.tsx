import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import App from './App.tsx'
import { StartScreen } from './components/StartScreen.tsx'
import { reachable, adoptLegacyVault, lastWorkspace, activateWorkspace, clearLastWorkspace } from './lib/workspaces.ts'
import type { Workspace } from './lib/workspaces.ts'
import { isTauri } from './lib/store.ts'

/**
 * Chooses between the start screen and an open workspace. The App is keyed by
 * workspace id, so switching remounts it from scratch: no note, conversation,
 * tag, commitment or redaction map from one workspace survives into another.
 */
export default function Root() {
  const [ready, setReady] = useState(false)
  const [ws, setWs] = useState<Workspace | null>(null)
  const [notice, setNotice] = useState('')

  // Dismiss the native Tauri splash once mounted (no-op in the web dev build).
  useEffect(() => {
    if (!isTauri()) return
    const t = setTimeout(() => invoke('close_splashscreen').catch(() => {}), 400)
    return () => clearTimeout(t)
  }, [])

  // Reopen the last workspace, like an editor reopening its last folder.
  useEffect(() => {
    void (async () => {
      await adoptLegacyVault()
      const last = lastWorkspace()
      if (last) {
        if (await reachable(last)) setWs(activateWorkspace(last))
        else setNotice(`Couldn't reopen “${last.name}”. Its folder was moved or deleted, or Xcape lost access to it.`)
      }
      setReady(true)
    })()
  }, [])

  useEffect(() => {
    document.title = ws ? `${ws.name} — Xcape` : 'Xcape'
  }, [ws])

  if (!ready) return null
  if (!ws) {
    return (
      <StartScreen
        notice={notice}
        onOpen={(w) => {
          setNotice('')
          setWs(activateWorkspace(w))
        }}
      />
    )
  }
  return (
    <App
      key={ws.id}
      workspace={ws}
      onClose={() => {
        clearLastWorkspace()
        setWs(null)
      }}
    />
  )
}
