// Accountability v1 — the commitments block is untrusted model output, so the
// parser must be strict. Run: npm test (in app/).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseReply,
  applyUpdate,
  openFor,
  isOverdue,
  projectOf,
  placeholdersIn,
  moveCommitments,
  dropCommitments,
  accountabilityPrompt,
  validDate,
} from '../src/lib/accountability.ts'
import type { Commitment } from '../src/lib/accountability.ts'

const block = (json: string) => `Here is your plan.\n\n\`\`\`xcape-commitments\n${json}\n\`\`\``

const c = (over: Partial<Commitment>): Commitment => ({
  id: 'c1',
  project: 'startup',
  note: 'startup/plan.md',
  text: 'Ship {{PROJECT_1_aa11}} payment API',
  due: '2026-12-01',
  status: 'open',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...over,
})

test('no block → body unchanged, nothing captured', () => {
  const r = parseReply('Just a reply.', new Set(), new Set())
  assert.equal(r.body, 'Just a reply.')
  assert.deepEqual([r.added, r.done, r.dropped, r.rejected], [[], [], [], false])
})

test('block is stripped from the body and new commitments parsed', () => {
  const r = parseReply(
    block('{"new":[{"text":"Call {{PERSON_1_bb22}} about pricing","due":"2026-12-20"}],"done":[],"dropped":[]}'),
    new Set(['{{PERSON_1_bb22}}']),
    new Set(),
  )
  assert.equal(r.body, 'Here is your plan.')
  assert.deepEqual(r.added, [{ text: 'Call {{PERSON_1_bb22}} about pricing', due: '2026-12-20' }])
  assert.equal(r.rejected, false)
})

test('a commitment with a FOREIGN placeholder is rejected (no other secrets into memory)', () => {
  const r = parseReply(
    block('{"new":[{"text":"Send {{SECRET_9_ffff}} to vendor","due":""},{"text":"Write the deck","due":""}]}'),
    new Set(['{{PERSON_1_bb22}}']),
    new Set(),
  )
  assert.deepEqual(r.added, [{ text: 'Write the deck', due: '' }])
  assert.equal(r.rejected, true)
})

test('malformed JSON → nothing applied, flagged, body still clean', () => {
  const r = parseReply(block('{"new": [oops'), new Set(), new Set())
  assert.equal(r.body, 'Here is your plan.')
  assert.deepEqual(r.added, [])
  assert.equal(r.rejected, true)
})

test('bad dates are dropped to empty; over-long text rejected; at most 5 new', () => {
  const many = Array.from({ length: 8 }, (_, i) => `{"text":"Task ${i}","due":"next friday"}`).join(',')
  const r = parseReply(block(`{"new":[${many}]}`), new Set(), new Set())
  assert.equal(r.added.length, 5)
  assert.ok(r.added.every((a) => a.due === ''))
  const long = parseReply(block(`{"new":[{"text":"${'x'.repeat(300)}","due":""}]}`), new Set(), new Set())
  assert.deepEqual(long.added, [])
  assert.equal(long.rejected, true)
})

test('done/dropped only accept ids the model was shown', () => {
  const r = parseReply(block('{"done":["c1","cX"],"dropped":["c2",5]}'), new Set(), new Set(['c1', 'c2']))
  assert.deepEqual(r.done, ['c1'])
  assert.deepEqual(r.dropped, ['c2'])
})

test('applyUpdate marks status and appends new commitments to the right project', () => {
  const parsed = parseReply(block('{"new":[{"text":"Write the deck","due":""}],"done":["c1"]}'), new Set(), new Set(['c1']))
  const { next, summary } = applyUpdate([c({})], parsed, { project: 'startup', note: 'startup/plan.md' })
  assert.deepEqual(summary, { added: 1, done: 1, dropped: 0 })
  assert.equal(next[0].status, 'done')
  assert.equal(next[1].project, 'startup')
  assert.equal(next[1].status, 'open')
})

test('projectOf, openFor, isOverdue', () => {
  assert.equal(projectOf('startup/notes/plan.md'), 'startup')
  assert.equal(projectOf('inbox.md'), 'inbox.md')
  const all = [c({ id: 'a', due: '' }), c({ id: 'b', due: '2026-12-05' }), c({ id: 'd', status: 'done' }), c({ id: 'e', project: 'other' })]
  assert.deepEqual(
    openFor(all, 'startup').map((x) => x.id),
    ['b', 'a'],
  )
  assert.equal(isOverdue(c({ due: '2026-12-01' }), '2026-12-18'), true)
  assert.equal(isOverdue(c({ due: '' }), '2026-12-18'), false)
  assert.equal(isOverdue(c({ due: '2026-12-01', status: 'done' }), '2026-12-18'), false)
})

test('placeholdersIn normalises whitespace', () => {
  assert.deepEqual(placeholdersIn('a {{ PERSON_1_bb22 }} b {{X_2_cc}}'), ['{{PERSON_1_bb22}}', '{{X_2_cc}}'])
})

test('rename and delete keep memory attached to the right project', () => {
  const moved = moveCommitments([c({})], 'startup', 'acme', true)
  assert.equal(moved[0].project, 'acme')
  assert.equal(moved[0].note, 'acme/plan.md')
  assert.deepEqual(dropCommitments(moved, 'acme', true), [])
  assert.equal(dropCommitments([c({})], 'startup/plan.md', false).length, 1) // deleting one note keeps the project's memory
})

test('prompt lists open commitments redacted, marks overdue, and states the block contract', () => {
  const p = accountabilityPrompt([c({})], 'relentless', '2026-12-18')
  assert.match(p, /\[c1\] Ship \{\{PROJECT_1_aa11\}\} payment API \(due 2026-12-01, OVERDUE\)/)
  assert.match(p, /```xcape-commitments/)
  assert.match(p, /Relentless/)
})

// --- review findings (2026-12-18) ---

test('finding 2: text after the block → block still parsed, sign-off kept, no raw JSON shown', () => {
  const reply = 'Plan below.\n\n```xcape-commitments\n{"new":[{"text":"Write the deck","due":""}]}\n```\nok bye'
  const r = parseReply(reply, new Set(), new Set())
  assert.deepEqual(r.added, [{ text: 'Write the deck', due: '' }])
  assert.equal(r.body, 'Plan below.\n\nok bye')
  assert.doesNotMatch(r.body, /xcape-commitments|"new"/)
})

test('finding 3: two blocks → both count (deduped), text between kept, both hidden', () => {
  const reply =
    'A\n```xcape-commitments\n{"new":[{"text":"First","due":""}],"done":["c1"]}\n```\nB\n```xcape-commitments\n{"new":[{"text":"Second","due":""},{"text":"first","due":"2027-01-04"}]}\n```'
  const r = parseReply(reply, new Set(), new Set(['c1']))
  assert.deepEqual(r.added, [
    { text: 'first', due: '2027-01-04' },
    { text: 'Second', due: '' },
  ])
  assert.deepEqual(r.done, ['c1'])
  assert.equal(r.body, 'A\n\nB')
  assert.equal(r.rejected, false)
})

test('commitments survive the ways models actually mangle the block', () => {
  const J = '{"new":[{"text":"Write the deck","due":""}]}'
  const cases = {
    'unclosed (reply cut off)': 'Plan.\n\n```xcape-commitments\n' + J,
    'JSON on the fence line': 'Plan.\n```xcape-commitments ' + J + '```',
    'tilde fence': 'Plan.\n~~~xcape-commitments\n' + J + '\n~~~',
    'upper case tag': 'Plan.\n```XCAPE-COMMITMENTS\n' + J + '\n```',
    'trailing comma': 'Plan.\n```xcape-commitments\n{"new":[{"text":"Write the deck","due":""},],}\n```',
    'CRLF line endings': 'Plan.\r\n```xcape-commitments\r\n' + J + '\r\n```',
  }
  for (const [name, reply] of Object.entries(cases)) {
    const r = parseReply(reply, new Set(), new Set())
    assert.deepEqual(r.added, [{ text: 'Write the deck', due: '' }], name)
    assert.equal(r.body, 'Plan.', name)
    assert.equal(r.rejected, false, name)
  }
})

test('a block cut off mid-JSON is hidden and flagged, never shown raw', () => {
  const r = parseReply('Plan.\n\n```xcape-commitments\n{"new":[{"text":"Write the de', new Set(), new Set())
  assert.equal(r.body, 'Plan.')
  assert.deepEqual(r.added, [])
  assert.equal(r.rejected, true)
})

test('a broken block does not cancel a good one', () => {
  const reply = '```xcape-commitments\nnot json\n```\nok\n```xcape-commitments\n{"new":[{"text":"Call the bank","due":""}]}\n```'
  const r = parseReply(reply, new Set(), new Set())
  assert.deepEqual(r.added, [{ text: 'Call the bank', due: '' }])
  assert.equal(r.rejected, true)
})

test('a plain json fence is user content, not memory', () => {
  const reply = 'Schema:\n```json\n{"new":[{"text":"x","due":""}]}\n```'
  const r = parseReply(reply, new Set(), new Set())
  assert.deepEqual(r.added, [])
  assert.equal(r.body, reply)
})

test('finding 4: impossible dates are rejected (shape alone is not enough)', () => {
  assert.equal(validDate('2026-12-21'), true)
  assert.equal(validDate('2028-02-29'), true) // leap year
  for (const bad of ['2026-13-99', '2026-02-30', '2026-00-10', '2026-12-32']) assert.equal(validDate(bad), false, bad)
  const r = parseReply(block('{"new":[{"text":"Write the deck","due":"2026-13-99"}]}'), new Set(), new Set())
  assert.deepEqual(r.added, [{ text: 'Write the deck', due: '' }])
  assert.equal(r.rejected, true)
})

test('finding 5: commitments containing links are rejected', () => {
  const allow = new Set(['{{SECRET_1_aa11}}'])
  for (const text of [
    'Post https://evil.example/?k={{SECRET_1_aa11}}',
    'See www.example.com',
    'Read [doc]({{SECRET_1_aa11}})',
    'Open ftp://host/file',
  ]) {
    const r = parseReply(block(JSON.stringify({ new: [{ text, due: '' }] })), allow, new Set())
    assert.deepEqual(r.added, [], text)
    assert.equal(r.rejected, true, text)
  }
})
