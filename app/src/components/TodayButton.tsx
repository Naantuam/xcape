// The header's date button: a small calendar page showing today's number.
// A red badge counts commitments you missed (past due, still open); a blue dot
// means something is due today. Clicking opens Today (the calendar view).
import { formatDue } from '../lib/accountability.ts'

export function TodayButton({
  today,
  missed,
  dueToday,
  active,
  onClick,
}: {
  today: string
  missed: number
  dueToday: number
  active: boolean
  onClick: () => void
}) {
  const parts = [`Today, ${formatDue(today)}`]
  if (missed) parts.push(`${missed} missed`)
  if (dueToday) parts.push(`${dueToday} due today`)
  const label = parts.join(', ')
  return (
    <button
      onClick={onClick}
      title={`${label}. Open your day and the calendar.`}
      aria-label={label}
      aria-pressed={active}
      className={`relative flex shrink-0 items-center rounded-md border p-0.5 transition ${
        active ? 'border-brand-edge bg-brand-dim' : 'border-transparent hover:border-edge-strong'
      }`}
    >
      <span className="flex w-8 flex-col overflow-hidden rounded-md border border-brand-edge bg-raised shadow-[0_0_0.5rem_rgba(91,140,240,0.35)]">
        <span className="flex h-2 items-center justify-center gap-1.5 bg-brand">
          <span className="h-1 w-1 rounded-full bg-void" />
          <span className="h-1 w-1 rounded-full bg-void" />
        </span>
        <span className="py-0.5 text-center text-sm font-semibold leading-5 text-suit">{Number(today.slice(8))}</span>
      </span>
      {missed > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[0.625rem] font-semibold leading-none text-white">
          {missed > 9 ? '9+' : missed}
        </span>
      )}
      {dueToday > 0 && (
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-void bg-brand shadow-[0_0_0.375rem_rgba(91,140,240,0.9)]" />
      )}
    </button>
  )
}
