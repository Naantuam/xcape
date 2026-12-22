// Screenshots from the desktop app (Rust: xcap). Whole screen (Xcape hides
// itself first) or one other app's window. The image comes back as JPEG bytes
// and stays on this computer: its text is read locally, the image is stored
// encrypted. Off until the user allows it in a native dialog (asked on first use;
// Privacy panel).

import { invoke } from '@tauri-apps/api/core'
import { isTauri } from './store.ts'

export type CapWindow = { id: number; title: string; app: string }

/** Only the desktop app can take screenshots; the browser preview can't. */
export const canScreenshot = isTauri

// The permission is kept and checked in Rust (the capture commands refuse
// without it); allowing it is only possible through a native dialog.
try {
  localStorage.removeItem('xcape.screenshots.v1') // the old webview-only setting
} catch {
  /* no storage */
}

export function screenshotsAllowed(): Promise<boolean> {
  return canScreenshot() ? invoke<boolean>('screenshots_allowed') : Promise.resolve(false)
}

/** Ask in a native dialog (yes is remembered). Resolves to whether screenshots are allowed. */
export function allowScreenshots(): Promise<boolean> {
  return invoke<boolean>('allow_screenshots')
}

export function disallowScreenshots(): Promise<void> {
  return invoke('disallow_screenshots')
}

const asJpeg = (buf: ArrayBuffer) => new Blob([buf], { type: 'image/jpeg' })

export async function captureScreen(): Promise<Blob> {
  return asJpeg(await invoke<ArrayBuffer>('capture_screen'))
}

export function listWindows(): Promise<CapWindow[]> {
  return invoke<CapWindow[]>('list_capture_windows')
}

export async function captureWindow(id: number): Promise<Blob> {
  return asJpeg(await invoke<ArrayBuffer>('capture_window', { id }))
}
