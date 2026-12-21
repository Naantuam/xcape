import { Helmet } from './SpaceArt.tsx'

export type TodayItem = { id: string; text: string; due: string; overdue: boolean; note: string }

function daysLeft(due: string, today: string): number {
  return Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
}

const noteName = (p: string) => p.replace(/\.md$/, '').split('/').pop()

function Section({
  title,
  list,
  tone,
  onOpenNote,
  onMark,
}: {
  title: string
  list: TodayItem[]
  tone: string
  onOpenNote: (path: string) => void
  onMark: (id: string, status: 'done' | 'dropped') => void
}) {
  return (
    list.length ? (
      <section>
        <h3 className={`mb-2 text-xs font-semibold uppercase tracking-wide ${tone}`}>
          {title} · {list.length}
        </h3>
        <ul className="space-y-1.5">
          {list.map((c) => (
            <li key={c.id} className="flex items-start gap-3 rounded-lg border border-edge bg-panel px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm text-suit">{c.text}</div>
                <div className={`mt-0.5 text-xs ${c.overdue ? 'text-danger' : 'text-faint'}`}>
                  {c.due ? `due ${c.due}` : 'no date'}
                  {c.note && (
                    <>
                      {' · '}
                      <button onClick={() => onOpenNote(c.note)} className="underline-offset-2 hover:text-suit hover:underline">
                        {noteName(c.note)}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={() => onMark(c.id, 'done')}
                className="shrink-0 rounded border border-brand-edge px-2 py-0.5 text-xs text-brand hover:bg-brand-dim"
              >
                ✓ Done
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null
  )
}

/**
 * The daily-driver home (req #4): what you open every morning. Goal and how
 * long is left, what's overdue or due soon, where you left off, and the quick
 * ways in. Built locally from the workspace — nothing here calls the AI.
 */
export function TodayView({
  workspaceName,
  goal,
  goalDue,
  today,
  items,
  recent,
  onOpenNote,
  onMark,
  onCapture,
  onCheckIn,
  onNewIdea,
  onSetPassphrase,
}: {
  workspaceName: string
  goal: string | null
  goalDue: string
  today: string
  items: TodayItem[]
  recent: string[]
  onOpenNote: (path: string) => void
  onMark: (id: string, status: 'done' | 'dropped') => void
  onCapture: () => void
  onCheckIn: () => void
  onNewIdea: () => void
  /** Set when the account has no recovery passphrase yet (released app only). */
  onSetPassphrase?: () => void
}) {
  const overdue = items.filter((i) => i.overdue)
  const soon = items.filter((i) => !i.overdue && i.due && daysLeft(i.due, today) <= 7)
  const later = items.filter((i) => !i.overdue && !(i.due && daysLeft(i.due, today) <= 7))
  const left = goalDue ? daysLeft(goalDue, today) : null

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-6 py-8">
        <header className="flex items-start gap-4">
          <Helmet size={48} />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-faint">
              Today · {today} · {workspaceName}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-suit">{goal ?? 'No goal set yet'}</h2>
            {left !== null && (
              <p className={`mt-0.5 text-sm ${left < 0 ? 'text-danger' : 'text-brand'}`}>
                {left < 0 ? `${-left} day${left === -1 ? '' : 's'} past the deadline` : left === 0 ? 'Deadline is today' : `${left} day${left === 1 ? '' : 's'} left`}
              </p>
            )}
          </div>
        </header>

        {onSetPassphrase && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-edge bg-brand-dim px-4 py-3">
            <p className="text-sm text-suit">
              Set your account passphrase so you can open your workspaces on another computer if this one is lost.
            </p>
            <button onClick={onSetPassphrase} className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-void hover:bg-brand/90">
              Set passphrase
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button onClick={onCapture} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-void hover:bg-brand/90">
            + Capture
          </button>
          <button onClick={onNewIdea} className="rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-white hover:border-brand-edge">
            New idea
          </button>
          <button
            onClick={onCheckIn}
            disabled={!items.length}
            className="rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-white hover:border-brand-edge disabled:cursor-not-allowed"
          >
            Check in with the AI
          </button>
        </div>

        <Section title="Overdue" list={overdue} tone="text-danger" onOpenNote={onOpenNote} onMark={onMark} />
        <Section title="Due this week" list={soon} tone="text-brand" onOpenNote={onOpenNote} onMark={onMark} />
        <Section title="Open" list={later} tone="text-faint" onOpenNote={onOpenNote} onMark={onMark} />
        {!items.length && (
          <p className="text-sm text-faint">No open commitments. Tell the AI what you'll do and by when, and it will keep track.</p>
        )}

        {recent.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Pick up where you left off</h3>
            <div className="flex flex-wrap gap-2">
              {recent.map((p) => (
                <button
                  key={p}
                  onClick={() => onOpenNote(p)}
                  className="rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-suit hover:border-brand-edge"
                >
                  {noteName(p)}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
