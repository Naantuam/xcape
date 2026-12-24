// Date + time picker for commitments (req #15). Our own month grid instead of
// <input type="date">, which the Linux desktop webview may show as a bare text box.
import { useState } from 'react'
import { formatDue, validTime } from '../lib/accountability.ts'
import { GlowIcon } from './GlowIcon.tsx'
import { monthDays, monthTitle, WEEKDAYS } from '../lib/calendar.ts'

export function MonthNav({
  year,
  month,
  onMove,
  onToday,
  big,
}: {
  year: number
  month: number
  onMove: (delta: number) => void
  onToday?: () => void
  big?: boolean
}) {
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => onMove(-1)} aria-label="Previous month" className="rounded-md p-1 hover:bg-white/5">
        <GlowIcon name="chevron" size={big ? 18 : 14} className="rotate-90" />
      </button>
      <span className={`${big ? 'min-w-[10rem] text-lg' : 'min-w-[7.5rem] text-sm'} text-center font-semibold text-suit`}>{monthTitle(year, month)}</span>
      <button onClick={() => onMove(1)} aria-label="Next month" className="rounded-md p-1 hover:bg-white/5">
        <GlowIcon name="chevron" size={big ? 18 : 14} className="-rotate-90" />
      </button>
      {onToday && (
        <button onClick={onToday} className="ml-1 rounded-md border border-edge px-2 py-0.5 text-xs text-moon hover:text-suit">
          Today
        </button>
      )}
    </div>
  )
}

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']

/** Pick a day (and optionally a time). Clear removes the date. */
export function DuePicker({
  due,
  time,
  today,
  onSave,
  onCancel,
}: {
  due: string
  time: string
  today: string
  onSave: (due: string, time: string) => void
  onCancel: () => void
}) {
  const start = due || today
  const [y, setY] = useState(Number(start.slice(0, 4)))
  const [m, setM] = useState(Number(start.slice(5, 7)) - 1)
  const [day, setDay] = useState(due)
  const [withTime, setWithTime] = useState(!!time)
  const [hh, setHh] = useState(time ? time.slice(0, 2) : '09')
  const [mm, setMm] = useState(time ? time.slice(3) : '00')
  const move = (d: number) => {
    const t = new Date(y, m + d, 1)
    setY(t.getFullYear())
    setM(t.getMonth())
  }
  const t = withTime ? `${hh}:${mm}` : ''
  const minutes = MINUTES.includes(mm) ? MINUTES : [...MINUTES, mm].sort()

  return (
    <div
      className="w-[17rem] rounded-xl border border-edge-strong bg-panel p-3 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <MonthNav year={y} month={m} onMove={move} />
      <div className="mt-2 grid grid-cols-7 gap-0.5 text-center text-[11px] text-faint">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w.slice(0, 2)}</span>
        ))}
        {monthDays(y, m).map((d) => {
          const inMonth = Number(d.slice(5, 7)) - 1 === m
          const sel = d === day
          return (
            <button
              key={d}
              onClick={() => setDay(d)}
              aria-label={formatDue(d)}
              aria-pressed={sel}
              className={`rounded-md py-1 text-xs transition ${
                sel
                  ? 'bg-brand font-semibold text-void'
                  : d === today
                    ? 'text-brand ring-1 ring-brand-edge'
                    : inMonth
                      ? 'text-suit hover:bg-white/5'
                      : 'text-faint/50 hover:bg-white/5'
              }`}
            >
              {Number(d.slice(8))}
            </button>
          )
        })}
      </div>
      <label className="mt-3 flex items-center gap-2 text-xs text-moon">
        <input type="checkbox" checked={withTime} onChange={(e) => setWithTime(e.target.checked)} disabled={!day} />
        At a time
        {withTime && (
          <span className="ml-auto flex items-center gap-1">
            <select aria-label="Hour" value={hh} onChange={(e) => setHh(e.target.value)} className="xc-select rounded border border-edge px-1 py-0.5 text-suit">
              {HOURS.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
            :
            <select aria-label="Minute" value={mm} onChange={(e) => setMm(e.target.value)} className="xc-select rounded border border-edge px-1 py-0.5 text-suit">
              {minutes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </span>
        )}
      </label>
      <p className="mt-2 min-h-[1rem] text-xs text-faint">
        {day ? `${formatDue(day, t)}${withTime ? '' : ' · reminder at 09:00'}` : 'No date'}
      </p>
      <div className="mt-2 flex items-center gap-2">
        {due && (
          <button onClick={() => onSave('', '')} className="text-xs text-faint hover:text-danger">
            Remove date
          </button>
        )}
        <button onClick={onCancel} className="ml-auto px-2 py-1 text-xs text-moon hover:text-suit">
          Cancel
        </button>
        <button
          onClick={() => onSave(day, day && validTime(t) ? t : '')}
          disabled={!day}
          className="rounded-md bg-brand px-3 py-1 text-xs font-medium text-void hover:bg-brand/90 disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </div>
  )
}

/**
 * A commitment's due date, with the confirm step: a date the AI worked out shows
 * "Check date" until the user says it's right or changes it.
 */
export function DueLine({
  due,
  time,
  confirmed,
  overdue,
  today,
  onConfirm,
  onReschedule,
}: {
  due: string
  time?: string
  confirmed?: boolean
  overdue?: boolean
  today: string
  onConfirm: () => void
  onReschedule: (due: string, time: string) => void
}) {
  const [picking, setPicking] = useState(false)
  const check = !!due && confirmed === false
  return (
    <span className="relative inline-flex flex-wrap items-center gap-1.5">
      <span className={overdue ? 'text-danger' : check ? 'text-suit' : 'text-faint'}>
        {due ? `due ${formatDue(due, time)}` : 'no date'}
      </span>
      {check && (
        <>
          <span className="rounded border border-dashed border-brand-edge px-1 text-[10px] uppercase tracking-wide text-brand">check date</span>
          <button onClick={onConfirm} className="rounded border border-brand-edge px-1.5 text-[11px] text-brand hover:bg-brand-dim">
            ✓ Right
          </button>
        </>
      )}
      <button onClick={() => setPicking(true)} className="text-[11px] text-faint underline-offset-2 hover:text-suit hover:underline">
        {due ? 'Change' : 'Set date'}
      </button>
      {picking && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPicking(false)} />
          <div className="absolute left-0 top-full z-50 mt-1">
            <DuePicker
              due={due}
              time={time ?? ''}
              today={today}
              onCancel={() => setPicking(false)}
              onSave={(d, t) => {
                setPicking(false)
                onReschedule(d, t)
              }}
            />
          </div>
        </>
      )}
    </span>
  )
}
