import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stripAttachments, attachmentMarkdown, attachmentId, attachmentPath, unusedAttachmentFiles, referencedAttachments } from '../src/lib/attachments.ts'

test('attached images never leave the note: replaced by a plain mention', () => {
  const md = `Before\n\n${attachmentMarkdown('abc123', 'Screenshot 10:15')}\n\nAfter ![x](https://e.com/a.png)`
  const out = stripAttachments(md)
  assert.ok(!out.includes('xcape-att:'), out)
  assert.match(out, /\[Screenshot 10:15 — kept encrypted in Xcape\]/)
  assert.match(out, /!\[x\]\(https:\/\/e\.com\/a\.png\)/) // other images untouched
})

test('attachment ids and paths', () => {
  assert.equal(attachmentId('xcape-att:abc_1-2'), 'abc_1-2')
  assert.equal(attachmentId('https://x/y.png'), null)
  assert.equal(attachmentId('xcape-att:../../etc'), null) // no path tricks
  assert.equal(attachmentPath('abc'), '.xcape/attachments/abc.enc')
  assert.equal(attachmentMarkdown('id1', 'a [b] c'), '![a b c](xcape-att:id1)')
})

test('images embedded in the text (data: URLs) never leave either', () => {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const md = [
    `Before ![secret login](data:image/png;base64,${b64}) after`,
    `<img alt="x" src="data:image/png;base64,${b64}">`,
    `[ref]: data:image/jpeg;base64,${b64}`,
    'Plain words stay.',
  ].join('\n')
  const out = stripAttachments(md)
  assert.ok(!out.includes(b64.slice(0, 20)), 'no image bytes')
  assert.ok(!out.includes('data:image'), 'no data: URL')
  assert.match(out, /Before \[secret login — image not sent\] after/)
  assert.match(out, /\[image — not sent\]/)
  assert.match(out, /Plain words stay\./)
})

test('unused images: only files no note refers to, never other files', () => {
  const notes = ['# A\n\n![s](xcape-att:keep1)', 'text xcape-att:keep2 in a link']
  const files = ['keep1.enc', 'keep2.enc', 'gone.enc', 'notes.txt']
  assert.deepEqual(unusedAttachmentFiles(files, notes), ['gone.enc'])
  assert.deepEqual(unusedAttachmentFiles(files, notes, new Set(['gone'])), [])
  assert.deepEqual([...referencedAttachments(notes[0])], ['keep1'])
})
