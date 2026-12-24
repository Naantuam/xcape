// Today (req #4 + #15): the month, sized to the screen, with what you missed
// and the selected day always in view. The date and goal live in the note bar.
// Built locally; nothing here calls the AI (Ask AI goes through the review gate).
import { useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { GlowIcon } from './GlowIcon.tsx'
import { Helmet } from './SpaceArt.tsx'
import { formatDue } from '../lib/accountability.ts'
import { monthDays, WEEKDAYS } from '../lib/calendar.ts'
import { MonthNav, DueLine } from './DuePicker.tsx'

export type CalItem = {
  id: string
  text: string
  due: string
  time?: string
  confirmed?: boolean
  status: 'open' | 'done' | 'dropped'
  overdue: boolean
  note: string
}

const noteName = (p: string) => p.replace(/\.md$/, '').split('/').pop()
const byTime = (a: CalItem, b: CalItem) => (a.time || '99').localeCompare(b.time || '99')
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))

function chipTone(c: CalItem): string {
  if (c.status === 'done') return 'border-edge text-faint line-through'
  if (c.overdue) return 'border-danger/50 bg-danger-dim text-danger'
  if (c.confirmed === false) return 'border-dashed border-brand-edge text-suit'
  return 'border-brand-edge bg-brand-dim/60 text-suit'
}

export function CalendarView({
  onSetPassphrase,
  today,
  items,
  onReschedule,
  onConfirm,
  onMark,
  onAdd,
  onOpenNote,
  onAsk,
  goalDue,
  onSetDeadline,
}: {
  /** Set when the account has no recovery passphrase yet (released app only). */
  onSetPassphrase?: () => void
  today: string
  items: CalItem[]
  onReschedule: (id: string, due: string, time: string) => void
  onConfirm: (id: string) => void
  onMark: (id: string, status: 'done' | 'dropped') => void
  /** Add a commitment the user typed (real text; App redacts it before storing). */
  onAdd: (text: string, due: string, time: string) => Promise<void>
  onOpenNote: (path: string) => void
  /** Ask the AI to check one decision against the goal and what else is due around then. */
  onAsk: (item: CalItem) => void
  /** The workspace goal's deadline (YYYY-MM-DD), or '' for none. */
  goalDue: string
  /** Set or clear ('') the goal's deadline; absent while there's no goal. */
  onSetDeadline?: (due: string) => void
}) {
  const [y, setY] = useState(Number(today.slice(0, 4)))
  const [m, setM] = useState(Number(today.slice(5, 7)) - 1)
  const [day, setDay] = useState(today)
  const [text, setText] = useState('')
  const [hour, setHour] = useState('')
  const [busy, setBusy] = useState(false)

  const byDay = useMemo(() => {
    const map = new Map<string, CalItem[]>()
    for (const c of items) {
      if (!c.due || c.status === 'dropped') continue
      map.set(c.due, [...(map.get(c.due) ?? []), c])
    }
    for (const l of map.values()) l.sort(byTime)
    return map
  }, [items])
  const undated = items.filter((c) => !c.due && c.status === 'open')
  const toCheck = items.filter((c) => c.status === 'open' && c.due && c.confirmed === false)
  const selected = byDay.get(day) ?? []
  const missed = items.filter((c) => c.status === 'open' && c.overdue).sort((a, b) => a.due.localeCompare(b.due))
  const [showUndated, setShowUndated] = useState(false)

  // Drag a commitment to another day (pointer events: HTML drag-and-drop is
  // unreliable in the Linux webview). A press that doesn't move is a click.
  const [drag, setDrag] = useState<{ text: string; x: number; y: number; over: string | null } | null>(null)
  const press = useRef<{ item: CalItem; sx: number; sy: number; moved: boolean } | null>(null)
  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-day]') as HTMLElement | null)?.dataset.day ?? null

  function startDrag(e: ReactPointerEvent, item: CalItem) {
    if (e.button !== 0 || item.status !== 'open') return
    press.current = { item, sx: e.clientX, sy: e.clientY, moved: false }
    const move = (ev: PointerEvent) => {
      const p = press.current
      if (!p) return
      if (!p.moved && Math.hypot(ev.clientX - p.sx, ev.clientY - p.sy) < 5) return
      p.moved = true
      setDrag({ text: p.item.text, x: ev.clientX, y: ev.clientY, over: dayAt(ev.clientX, ev.clientY) })
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      const p = press.current
      press.current = null
      setDrag(null)
      if (!p?.moved || ev.type === 'pointercancel') return
      const to = dayAt(ev.clientX, ev.clientY)
      if (to && to !== p.item.due) {
        onReschedule(p.item.id, to, p.item.time ?? '')
        pick(to) // the day it moved to, so Ask AI is one click away
      }
      // The click that ends a drag (if the browser sends one) is not a day pick.
      const swallow = (c: MouseEvent) => c.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const move = (d: number) => {
    const t = new Date(y, m + d, 1)
    setY(t.getFullYear())
    setM(t.getMonth())
  }
  async function add() {
    if (!text.trim() || busy) return
    setBusy(true)
    try {
      await onAdd(text.trim(), day, hour ? `${hour}:00` : '')
      setText('')
      setHour('')
    } finally {
      setBusy(false)
    }
  }

  const row = (c: CalItem) => (
    <li key={c.id} className="rounded-lg border border-edge bg-panel px-3 py-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className={`text-sm ${c.status === 'done' ? 'text-faint line-through' : 'text-suit'}`}>{c.text}</div>
          <div className="mt-0.5 text-xs">
            <DueLine
              due={c.due}
              time={c.time}
              confirmed={c.confirmed}
              overdue={c.overdue}
              today={today}
              onConfirm={() => onConfirm(c.id)}
              onReschedule={(d, t) => onReschedule(c.id, d, t)}
            />
            {c.note && (
              <>
                <span className="text-faint"> · </span>
                <button onClick={() => onOpenNote(c.note)} className="text-faint underline-offset-2 hover:text-suit hover:underline">
                  {noteName(c.note)}
                </button>
              </>
            )}
          </div>
        </div>
        {c.status === 'open' && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => onAsk(c)}
              title="Ask the AI to check this decision against your goal and what else is due around then"
              className="rounded border border-edge px-2 py-0.5 text-xs text-moon hover:border-brand-edge hover:text-suit"
            >
              Ask AI
            </button>
            <button
              onClick={() => onMark(c.id, 'done')}
              className="rounded border border-brand-edge px-2 py-0.5 text-xs text-brand hover:bg-brand-dim"
            >
              ✓ Done
            </button>
          </div>
        )}
      </div>
    </li>
  )

  // Picking a greyed-out day from the month before or after moves the calendar there.
  const pick = (d: string) => {
    setDay(d)
    setShowUndated(false)
    const dy = Number(d.slice(0, 4))
    const dm = Number(d.slice(5, 7)) - 1
    if (dy !== y || dm !== m) {
      setY(dy)
      setM(dm)
    }
  }
  const goToday = () => {
    setY(Number(today.slice(0, 4)))
    setM(Number(today.slice(5, 7)) - 1)
    pick(today)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 lg:px-6">
        {onSetPassphrase && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-lg border border-brand-edge bg-brand-dim px-4 py-2.5">
            <p className="text-sm text-suit">
              Set your account passphrase so you can open your workspaces on another computer if this one is lost.
            </p>
            <button onClick={onSetPassphrase} className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-void hover:bg-brand/90">
              Set passphrase
            </button>
          </div>
        )}

        {missed.length > 0 && (
          <section className="shrink-0 rounded-lg border border-danger/40 bg-danger-dim/50 px-3 py-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-danger">
              Missed · {missed.length}
              <span className="ml-2 font-normal normal-case tracking-normal text-moon">Mark it done, or give it a new date.</span>
            </h3>
            <ul className="mt-2 max-h-28 space-y-1.5 overflow-y-auto pr-1">{missed.map(row)}</ul>
          </section>
        )}

        {toCheck.length > 0 && (
          <section className="shrink-0 rounded-lg border border-brand-edge bg-brand-dim/40 px-3 py-2">
            <h3 className="text-xs font-semibold text-brand">
              Check {toCheck.length === 1 ? 'this date' : `these ${toCheck.length} dates`}: the AI worked {toCheck.length === 1 ? 'it' : 'them'} out from what you said
            </h3>
            <ul className="mt-2 max-h-28 space-y-1.5 overflow-y-auto pr-1">{toCheck.map(row)}</ul>
          </section>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Helmet size={34} />
            <MonthNav year={y} month={m} onMove={move} onToday={goToday} big />
          </div>
          <button
            onClick={() => setShowUndated((v) => !v)}
            aria-pressed={showUndated}
            title="Open commitments that have no date yet"
            className={`rounded-md border px-2 py-1 text-xs transition ${
              showUndated ? 'border-brand-edge bg-brand-dim text-brand' : 'border-edge text-moon hover:border-edge-strong hover:text-suit'
            }`}
          >
            No date yet · {undated.length}
          </button>
        </div>

        {/* The month fills the space that's left; six rows share it equally. */}
        <div className="grid min-h-[16rem] flex-1 grid-cols-7 grid-rows-[auto_repeat(6,minmax(0,1fr))] overflow-hidden rounded-xl border border-edge text-xs">
          {WEEKDAYS.map((w) => (
            <div key={w} className="border-b border-edge bg-panel px-2 py-1.5 text-center font-semibold text-faint">
              {w}
            </div>
          ))}
          {monthDays(y, m).map((d, i) => {
            const list = byDay.get(d) ?? []
            const inMonth = Number(d.slice(5, 7)) - 1 === m
            const sel = d === day && !showUndated
            return (
              <div
                key={d}
                role="button"
                tabIndex={0}
                data-day={d}
                onClick={() => pick(d)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick(d)
                  }
                }}
                title={d === goalDue ? 'Goal deadline' : undefined}
                aria-label={`${formatDue(d)}${d === goalDue ? ', goal deadline' : ''}${list.length ? `, ${list.length} due` : ''}`}
                aria-pressed={sel}
                className={`flex min-h-0 flex-col items-stretch gap-px overflow-hidden border-edge p-0.5 text-left transition ${i % 7 ? 'border-l' : ''} ${
                  i >= 7 ? 'border-t' : ''
                } ${
                  drag?.over === d
                    ? 'bg-brand-dim/70 ring-2 ring-inset ring-brand'
                    : sel
                      ? 'bg-brand-dim/40 ring-1 ring-inset ring-brand-edge'
                      : d === goalDue
                        ? 'bg-visor-dim/50 ring-1 ring-inset ring-visor-edge'
                        : 'hover:bg-white/[0.03]'
                } ${goalDue && d > goalDue ? 'xc-past-deadline' : ''} ${inMonth ? '' : 'opacity-45'} cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand`}
              >
                <span className="flex shrink-0 items-center justify-between">
                  <span className="flex items-center gap-0.5 px-0.5 text-[0.6875rem] text-faint">
                    {d === goalDue && <GlowIcon name="flag" size={13} className="text-visor! drop-shadow-[0_0_4px_rgba(230,171,61,0.8)]" />}
                    {list.length > 2 ? `+${list.length - 2}` : ''}
                  </span>
                  <span className={`rounded-full px-1.5 text-[0.6875rem] ${d === today ? 'bg-brand font-semibold text-void' : 'text-moon'}`}>
                    {Number(d.slice(8))}
                  </span>
                </span>
                {list.slice(0, 2).map((c) => (
                  <span
                    key={c.id}
                    onPointerDown={(e) => startDrag(e, c)}
                    className={`shrink-0 touch-none select-none truncate rounded border px-1 text-[0.6875rem] leading-[0.875rem] ${chipTone(c)} ${
                      c.status === 'open' ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                    title={c.status === 'open' ? `${c.text}. Drag to another day to move it.` : c.text}
                  >
                    {c.time && <span className="mr-1 opacity-70">{c.time}</span>}
                    {c.text}
                  </span>
                ))}
              </div>
            )
          })}
        </div>
      </div>

      {/* Always in view: the selected day (or the undated list) and a quick add. */}
      <section
        aria-label={showUndated ? 'No date yet' : `Selected day: ${formatDue(day)}`}
        className="mt-3 shrink-0 border-t border-edge bg-panel/95 py-2.5 pl-[4.75rem] pr-4 backdrop-blur lg:pr-6"
      >
        {showUndated ? (
          <>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-brand">
              No date yet · {undated.length}
              <span className="ml-2 font-normal normal-case tracking-normal text-faint">Use Change to give one a date</span>
            </h3>
            {undated.length > 0 ? (
              <ul className="mt-2 max-h-[6.75rem] space-y-1.5 overflow-y-auto pr-1">{undated.map(row)}</ul>
            ) : (
              <p className="mt-1 text-sm text-faint">Every open commitment has a date.</p>
            )}
          </>
        ) : (
          <>
            <h3 className={`text-xs font-semibold uppercase tracking-wide ${day === today ? 'text-brand' : 'text-faint'}`}>
              {day === today ? `Today · ${formatDue(day)}` : formatDue(day)}
              <span className="ml-2 font-normal normal-case tracking-normal text-faint">
                {selected.length ? `${selected.length} due` : day === today ? 'Nothing due today' : 'Nothing due this day'}
              </span>
              {onSetDeadline && (
                <button
                  onClick={() => onSetDeadline(day === goalDue ? '' : day)}
                  title={day === goalDue ? 'Remove the goal deadline' : 'Make this day the goal deadline'}
                  className={`float-right -mt-0.5 flex items-center gap-1 rounded border px-1.5 py-0.5 text-[0.6875rem] font-normal normal-case tracking-normal transition ${
                    day === goalDue ? 'border-visor-edge bg-visor-dim text-visor hover:opacity-80' : 'border-edge text-moon hover:border-visor-edge hover:text-visor'
                  }`}
                >
                  <GlowIcon name="flag" size={12} glow={day === goalDue} className="text-visor!" />
                  {day === goalDue ? 'Goal deadline · remove' : 'Set as goal deadline'}
                </button>
              )}
            </h3>
            {selected.length > 0 && <ul className="mt-2 max-h-[6.75rem] space-y-1.5 overflow-y-auto pr-1">{selected.map(row)}</ul>}
            <div className="mt-2 flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void add()}
                placeholder="Add a commitment for this day…"
                aria-label="New commitment"
                className="min-w-0 flex-1 rounded-lg border border-edge bg-void px-3 py-1.5 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none"
              />
              <select
                aria-label="Time"
                value={hour}
                onChange={(e) => setHour(e.target.value)}
                className="xc-select w-[6.5rem] shrink-0 rounded-lg border border-edge py-1.5 pl-2 text-sm text-suit focus:border-brand-edge focus:outline-none"
              >
                <option value="">Any time</option>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
              <button
                onClick={() => void add()}
                disabled={!text.trim() || busy}
                className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-void hover:bg-brand/90 disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </>
        )}
      </section>

      {drag && (
        <div
          className="pointer-events-none fixed z-50 max-w-[14rem] truncate rounded border border-brand bg-brand-dim px-2 py-0.5 text-xs text-suit shadow-[0_0_0.75rem_rgba(91,140,240,0.6)]"
          style={{ left: drag.x + 12, top: drag.y + 8 }}
        >
          {drag.over ? `${drag.text} → ${formatDue(drag.over)}` : drag.text}
        </div>
      )}
    </div>
  )
}
