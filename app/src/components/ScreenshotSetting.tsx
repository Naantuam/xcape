// Privacy → Screenshots: the app-wide permission (kept in Rust; asked on first
// use in Capture). Allowing always goes through the native dialog.
import { useEffect, useState } from 'react'
import { canScreenshot, screenshotsAllowed, allowScreenshots, disallowScreenshots } from '../lib/screenCapture.ts'

export function ScreenshotSetting() {
  const [on, setOn] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    screenshotsAllowed()
      .then((v) => live && setOn(v))
      .catch(() => live && setOn(false))
    return () => {
      live = false
    }
  }, [])
  if (!canScreenshot()) return null

  async function toggle() {
    setError('')
    try {
      if (on) {
        await disallowScreenshots()
        setOn(false)
      } else setOn(await allowScreenshots())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className="rounded-lg border border-edge p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">Screenshots</h3>
      <p className="mt-1 text-xs text-suit">
        Capture can take screenshots:{' '}
        <span className={on ? 'text-brand' : 'text-faint'}>{on === null ? '…' : on ? 'allowed' : 'off'}</span>
      </p>
      <p className="mt-1 text-xs text-faint">Images stay on this computer, encrypted. Only text read from them can be sent to the AI, after your review.</p>
      <button
        onClick={() => void toggle()}
        disabled={on === null}
        className="mt-2 rounded-md border border-edge px-3 py-1.5 text-xs text-suit hover:bg-white/5 disabled:opacity-40"
      >
        {on ? 'Turn off' : 'Allow…'}
      </button>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </section>
  )
}
