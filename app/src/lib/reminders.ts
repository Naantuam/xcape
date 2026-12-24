// Reminders (req #15, 2026-12-23): a system notification at a commitment's
// date and time. Local only: no server, no push service, nothing is sent.
//
// Privacy shape:
// - Commitment text lives encrypted in each workspace. Outside it (here, in
//   localStorage) the schedule keeps ONLY ids and times, never text, so a
//   reminder can still fire while another workspace (or none) is open.
// - The text is filled in only for the workspace that is open and unlocked
//   (it registers a lookup). Otherwise the notification is generic:
//   "A commitment is due in “Workspace”".
// - Privacy setting: "Just say something is due" never puts text in a notification.
// - Xcape must be running (closing the window keeps it in the tray).

import { invoke } from '@tauri-apps/api/core'
import { isTauri } from './store.ts'
import { remindAt, formatDue } from './accountability.ts'
import type { Commitment } from './accountability.ts'

const SCHEDULE_KEY = 'xcape.reminders.v1'
const FIRED_KEY = 'xcape.reminders.fired.v1'
const DETAIL_KEY = 'xcape.reminders.detail.v1'
const MAX_FIRED = 500
const TICK_MS = 20_000

type Entry = { id: string; at: number }
type Schedule = Record<string, { name: string; items: Entry[] }>

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
function write(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage full or blocked: reminders just won't persist */
  }
}

/** Whether notifications may say WHAT is due (default) or only that something is. */
export function reminderDetail(): boolean {
  return read<string>(DETAIL_KEY, 'show') !== 'hide'
}
export function setReminderDetail(show: boolean): void {
  write(DETAIL_KEY, show ? 'show' : 'hide')
}

/** The schedule entries for one workspace's open, dated commitments (ids + times only). */
export function scheduleFor(commitments: Commitment[]): Entry[] {
  const out: Entry[] = []
  for (const c of commitments) {
    if (c.status !== 'open') continue
    const at = remindAt(c)
    if (at !== null) out.push({ id: c.id, at })
  }
  return out
}

/** Replace a workspace's part of the schedule (call whenever its commitments change). */
export function syncReminders(wsId: string, wsName: string, commitments: Commitment[]): void {
  const s = read<Schedule>(SCHEDULE_KEY, {})
  const items = scheduleFor(commitments)
  if (items.length) s[wsId] = { name: wsName, items }
  else delete s[wsId]
  write(SCHEDULE_KEY, s)
}

/** Forget a workspace's reminders (removed from the list). */
export function forgetReminders(wsId: string): void {
  const s = read<Schedule>(SCHEDULE_KEY, {})
  delete s[wsId]
  write(SCHEDULE_KEY, s)
}

const firedKey = (wsId: string, e: Entry) => `${wsId}:${e.id}@${e.at}` // a new time re-arms it

/** Entries due by `now` that haven't fired yet, grouped by workspace. Pure: for tests. */
export function dueNow(s: Schedule, fired: ReadonlySet<string>, now: number): { wsId: string; name: string; items: Entry[] }[] {
  const out: { wsId: string; name: string; items: Entry[] }[] = []
  for (const [wsId, w] of Object.entries(s)) {
    const items = w.items.filter((e) => e.at <= now && !fired.has(firedKey(wsId, e)))
    if (items.length) out.push({ wsId, name: w.name, items })
  }
  return out
}

// The open, unlocked workspace lends its (decrypted) text, for that workspace only.
type Lookup = (id: string) => { text: string; due: string; time?: string } | null
let open: { wsId: string; lookup: Lookup } | null = null
export function setOpenWorkspace(wsId: string | null, lookup?: Lookup): void {
  open = wsId && lookup ? { wsId, lookup } : null
}

// In-app listeners (a banner when Xcape is in front; the browser preview).
type Listener = (title: string, body: string) => void
const listeners = new Set<Listener>()
export function onReminder(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The notification for one workspace's due items. Pure: for tests. */
export function message(
  name: string,
  items: { text: string; due: string; time?: string }[] | null,
  count: number,
  detail: boolean,
): { title: string; body: string } {
  if (detail && items && items.length === 1) {
    const it = items[0]
    return { title: `Due: ${it.text}`, body: `${formatDue(it.due, it.time)} · ${name}` }
  }
  if (detail && items && items.length > 1) {
    return { title: `${count} commitments due · ${name}`, body: items.map((i) => `• ${i.text}`).join('\n') }
  }
  return {
    title: count === 1 ? 'A commitment is due' : `${count} commitments are due`,
    body: `In “${name}”. Open Xcape to see ${count === 1 ? 'it' : 'them'}.`,
  }
}

async function show(title: string, body: string): Promise<void> {
  listeners.forEach((l) => l(title, body))
  if (isTauri()) {
    await invoke('notify', { title, body }).catch(() => {})
  } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, { body })
  }
}

/** Check once: notify everything due, then remember it fired. */
export async function checkReminders(now = Date.now()): Promise<void> {
  const s = read<Schedule>(SCHEDULE_KEY, {})
  const fired = new Set(read<string[]>(FIRED_KEY, []))
  const groups = dueNow(s, fired, now)
  if (!groups.length) return
  const detail = reminderDetail()
  for (const g of groups) {
    for (const e of g.items) fired.add(firedKey(g.wsId, e))
    const texts =
      open && open.wsId === g.wsId
        ? g.items.map((e) => open!.lookup(e.id)).filter((x): x is NonNullable<typeof x> => x !== null)
        : null
    const m = message(g.name, texts && texts.length === g.items.length ? texts : null, g.items.length, detail)
    await show(m.title, m.body)
  }
  write(FIRED_KEY, [...fired].slice(-MAX_FIRED))
}

/** Start the reminder clock (once per app). Returns a stop function. */
export function startReminders(): () => void {
  void checkReminders()
  const t = window.setInterval(() => void checkReminders(), TICK_MS)
  return () => window.clearInterval(t)
}
