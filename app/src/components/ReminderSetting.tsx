// Privacy → Reminders: whether a notification says WHAT is due, or only that
// something is (notifications can show on a locked screen and stay in the
// system's notification list, outside Xcape's encryption).
import { useState } from 'react'
import { reminderDetail, setReminderDetail } from '../lib/reminders.ts'

export function ReminderSetting() {
  const [show, setShow] = useState(reminderDetail)
  const pick = (v: boolean) => {
    setReminderDetail(v)
    setShow(v)
  }
  return (
    <section className="rounded-lg border border-edge p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">Reminders</h3>
      <p className="mt-1 text-xs text-faint">
        A notification on this computer at a commitment's date and time, while Xcape runs (closing the window keeps it in the tray). Nothing is sent anywhere.
      </p>
      <div className="mt-2 space-y-1 text-xs text-suit">
        <label className="flex items-start gap-2">
          <input type="radio" name="reminder-detail" checked={show} onChange={() => pick(true)} className="mt-0.5" />
          <span>
            Say what's due <span className="text-faint">(e.g. “Due: send the draft to Dana”)</span>
            <span className="block text-faint">Shown on your lock screen and kept in your system's notification history.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="reminder-detail" checked={!show} onChange={() => pick(false)} className="mt-0.5" />
          <span>
            Just say something is due <span className="text-faint">(nothing private on the lock screen or in the notification list)</span>
          </span>
        </label>
      </div>
    </section>
  )
}
