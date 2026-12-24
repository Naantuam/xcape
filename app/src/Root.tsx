import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import App from './App.tsx'
import { StartScreen } from './components/StartScreen.tsx'
import { reachable, adoptLegacyVault, lastWorkspace, activateWorkspace, clearLastWorkspace } from './lib/workspaces.ts'
import type { Workspace } from './lib/workspaces.ts'
import { isTauri } from './lib/store.ts'
import { startReminders } from './lib/reminders.ts'
import { Intro } from './components/Intro.tsx'
import { introSeen, markIntroSeen } from './lib/intro.ts'

/**
 * Chooses between the start screen and an open workspace. The App is keyed by
 * workspace id, so switching remounts it from scratch: no note, conversation,
 * tag, commitment or redaction map from one workspace survives into another.
 */
export default function Root() {
  const [ready, setReady] = useState(false)
  const [ws, setWs] = useState<Workspace | null>(null)
  const [notice, setNotice] = useState('')
  // The workspace just left with "Switch workspace": the start screen offers a way back to it.
  const [previous, setPrevious] = useState<Workspace | null>(null)
  // First run: the Dream Slides come before the start screen (once; replayable).
  const [intro, setIntro] = useState(() => !introSeen())

  // Dismiss the native Tauri splash once mounted (no-op in the web dev build).
  useEffect(() => {
    if (!isTauri()) return
    const t = setTimeout(() => invoke('close_splashscreen').catch(() => {}), 400)
    return () => clearTimeout(t)
  }, [])

  // Reminders run for the whole app, whichever workspace is open (or none).
  useEffect(() => startReminders(), [])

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
  if (!ws && intro) {
    return (
      <Intro
        onDone={() => {
          markIntroSeen()
          setIntro(false)
        }}
      />
    )
  }
  if (!ws) {
    return (
      <StartScreen
        onIntro={() => setIntro(true)}
        notice={notice}
        back={previous}
        onOpen={(w) => {
          setNotice('')
          setPrevious(null)
          setWs(activateWorkspace(w))
        }}
      />
    )
  }
  return (
    <App
      key={ws.id}
      workspace={ws}
      onClose={(canReturn) => {
        clearLastWorkspace()
        setPrevious(canReturn ? ws : null)
        setWs(null)
      }}
    />
  )
}
