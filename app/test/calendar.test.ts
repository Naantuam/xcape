// Dates, times, the confirm step and reminders (req #15). Run: npm test (in app/).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseReply,
  applyUpdate,
  validTime,
  remindAt,
  formatDue,
  reschedule,
  confirmDue,
  newCommitment,
  accountabilityPrompt,
  isOverdue,
} from '../src/lib/accountability.ts'
import type { Commitment } from '../src/lib/accountability.ts'
import { monthDays } from '../src/lib/calendar.ts'
import { dueNow, message, scheduleFor } from '../src/lib/reminders.ts'

const block = (o: unknown) => `Plan.\n\`\`\`xcape-commitments\n${JSON.stringify(o)}\n\`\`\``
const ctx = { project: 'p', note: 'p.md' }

test('the AI can give a time; a bad time is dropped (and flagged), never stored', () => {
  const p = parseReply(
    block({ new: [{ text: 'Send the draft', due: '2026-12-25', time: '15:00' }, { text: 'Call back', due: '2026-12-26', time: '25:61' }] }),
    new Set(),
    new Set(),
  )
  assert.deepEqual(p.added, [
    { text: 'Send the draft', due: '2026-12-25', time: '15:00' },
    { text: 'Call back', due: '2026-12-26' },
  ])
  assert.equal(p.rejected, true)
  // A time without a day means nothing: dropped.
  assert.deepEqual(parseReply(block({ new: [{ text: 'X', due: '', time: '10:00' }] }), new Set(), new Set()).added, [{ text: 'X', due: '' }])
  for (const bad of ['24:00', '9:00', '12:5', '12:60', 'noon', '']) assert.equal(validTime(bad), false, bad)
  for (const ok of ['00:00', '09:30', '23:59']) assert.equal(validTime(ok), true, ok)
})

test('an AI-derived date is NOT confirmed until the user confirms or changes it', () => {
  const p = parseReply(block({ new: [{ text: 'Send the draft', due: '2026-12-25' }, { text: 'Think about pricing', due: '' }] }), new Set(), new Set())
  const { next } = applyUpdate([], p, ctx)
  assert.equal(next[0].confirmed, false) // the AI worked the date out
  assert.equal(next[1].confirmed, true) // no date: nothing to confirm
  const confirmed = confirmDue(next, next[0].id)
  assert.equal(confirmed[0].confirmed, true)
  const moved = reschedule(next, next[0].id, '2026-12-28', '10:30')
  assert.deepEqual([moved[0].due, moved[0].time, moved[0].confirmed], ['2026-12-28', '10:30', true])
})

test('the user can only set real dates and times', () => {
  const c = newCommitment('Pay invoice', '2026-12-24', '', ctx)
  assert.equal(c.confirmed, true)
  assert.throws(() => reschedule([c], c.id, '2026-02-30', ''))
  assert.throws(() => reschedule([c], c.id, '2026-12-24', '7pm'))
  assert.throws(() => reschedule([c], c.id, '', '10:00')) // a time needs a day
  assert.throws(() => newCommitment('X', '2026-13-01', '', ctx))
  assert.equal(reschedule([c], c.id, '', '')[0].due, '') // clearing is fine
})

test('reminder time: the set time, else 09:00 that day; formatting', () => {
  assert.equal(remindAt({ due: '2026-12-25', time: '15:30' }), new Date(2026, 11, 25, 15, 30).getTime())
  assert.equal(remindAt({ due: '2026-12-25' }), new Date(2026, 11, 25, 9, 0).getTime())
  assert.equal(remindAt({ due: '' }), null)
  assert.equal(formatDue('2026-12-25', '15:00'), 'Fri 25 Dec 2026, 15:00')
  assert.equal(formatDue('2026-12-25'), 'Fri 25 Dec 2026')
})

test('the prompt shows the time and asks for one only when the user named it', () => {
  const c: Commitment = { ...newCommitment('Send it', '2026-12-25', '15:00', ctx) }
  const prompt = accountabilityPrompt([c], 'balanced', '2026-12-23')
  assert.match(prompt, /due 2026-12-25 15:00/)
  assert.match(prompt, /"time":"HH:MM 24h or empty"/)
})

test('schedule keeps ids and times only (no text), open + dated only', () => {
  const open = newCommitment('Secret client call', '2026-12-25', '15:00', ctx)
  const done = { ...newCommitment('Old', '2026-12-20', '', ctx), status: 'done' as const }
  const undated = newCommitment('Some day', '', '', ctx)
  const s = scheduleFor([open, done, undated])
  assert.deepEqual(s, [{ id: open.id, at: new Date(2026, 11, 25, 15, 0).getTime() }])
  assert.ok(!JSON.stringify(s).includes('Secret'))
})

test('due reminders fire once per time; a new time re-arms', () => {
  const at = new Date(2026, 11, 25, 15, 0).getTime()
  const sched = { ws1: { name: 'Northwind website', items: [{ id: 'a', at }, { id: 'b', at: at + 3_600_000 }] } }
  assert.deepEqual(dueNow(sched, new Set(), at - 1), [])
  assert.deepEqual(dueNow(sched, new Set(), at)[0].items.map((e) => e.id), ['a'])
  assert.deepEqual(dueNow(sched, new Set([`ws1:a@${at}`]), at), [])
  // moved to a new time → fires again at that time
  const moved = { ws1: { name: 'N', items: [{ id: 'a', at: at + 60_000 }] } }
  assert.equal(dueNow(moved, new Set([`ws1:a@${at}`]), at + 60_000).length, 1)
})

test('notification text: details only when allowed and known; otherwise generic', () => {
  const one = [{ text: 'Send the draft to Dana', due: '2026-12-25', time: '15:00' }]
  assert.deepEqual(message('Northwind website', one, 1, true), { title: 'Due: Send the draft to Dana', body: 'Fri 25 Dec 2026, 15:00 · Northwind website' })
  const hidden = message('Northwind website', one, 1, false)
  assert.ok(!JSON.stringify(hidden).includes('Dana'))
  assert.equal(hidden.title, 'A commitment is due')
  assert.equal(message('W', null, 2, true).title, '2 commitments are due') // other workspace: no text known
})

test('month grid: 42 days, Monday first, covers the month', () => {
  const d = monthDays(2026, 11) // December 2026 starts on a Tuesday
  assert.equal(d.length, 42)
  assert.equal(d[0], '2026-11-30') // Monday
  assert.equal(d[1], '2026-12-01')
  assert.ok(d.includes('2026-12-31'))
})

test('a time that has passed today counts as overdue', () => {
  const c = newCommitment('Call', '2026-12-23', '15:00', ctx)
  assert.equal(isOverdue(c, '2026-12-23', new Date(2026, 11, 23, 14, 59)), false)
  assert.equal(isOverdue(c, '2026-12-23', new Date(2026, 11, 23, 15, 0)), true)
  assert.equal(isOverdue({ ...c, time: undefined }, '2026-12-23', new Date(2026, 11, 23, 23, 0)), false) // no time: due all day
  assert.equal(isOverdue(c, '2026-12-24', new Date(2026, 11, 24, 8, 0)), true)
})
