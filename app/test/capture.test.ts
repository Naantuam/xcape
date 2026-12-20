import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suggestDestinations, appendCapture, searchNotes, keywords, INBOX } from '../src/lib/capture.ts'
import { identityLine, exportFooter, shareText, NO_SIGNATURE } from '../src/lib/exportDoc.ts'

const notes = [
  { path: 'Plan.md', content: '# Plan\n\nLaunch the Northwind website by March.' },
  { path: 'clients/Budget.md', content: '# Budget\n\nHosting costs and invoices.' },
  { path: 'exports/Plan (share-safe) 2026-12-20.md', content: 'Northwind website launch' },
  { path: INBOX, content: '# Inbox\n\nwebsite website website' },
]

test('capture is filed by local word overlap; title words weigh more', () => {
  assert.deepEqual(suggestDestinations('The Northwind website needs a booking page', notes), ['Plan.md'])
  assert.equal(suggestDestinations('hosting invoices are late', notes)[0], 'clients/Budget.md')
  assert.equal(suggestDestinations('budget for snacks', notes)[0], 'clients/Budget.md') // title hit alone (3)
})

test('no meaningful match → no suggestion (falls back to Inbox); exports and Inbox never suggested', () => {
  assert.deepEqual(suggestDestinations('buy printer ink', notes), [])
  assert.ok(!suggestDestinations('Northwind website launch', notes).some((p) => p.startsWith('exports/') || p === INBOX))
  assert.equal(keywords('the and for with').size, 0)
})

test('appendCapture adds a dated section and keeps the note', () => {
  assert.equal(appendCapture('# Plan\n\nx\n\n', ' idea ', '2026-12-20 09:15'), '# Plan\n\nx\n\n### Captured 2026-12-20 09:15\n\nidea\n')
  assert.equal(appendCapture('', 'idea', 'd'), '### Captured d\n\nidea\n')
})

test('search hits titles first, with a snippet from the text', () => {
  const hits = searchNotes('budget', notes)
  assert.equal(hits[0].path, 'clients/Budget.md')
  const t = searchNotes('MARCH', notes)
  assert.equal(t[0].path, 'Plan.md')
  assert.match(t[0].snippet, /by March/)
  assert.deepEqual(searchNotes('   ', notes), [])
})

test('identity is off by default and only what is ticked appears', () => {
  const id = { name: 'Sam Okoro', company: 'Acme' }
  assert.equal(identityLine(id, NO_SIGNATURE), '')
  assert.equal(exportFooter(true, 2, '2026-12-20', identityLine(id, NO_SIGNATURE)), 'Share-safe copy · 2 sensitive values replaced · 2026-12-20')
  assert.equal(identityLine(id, { name: true, company: false, recipient: '' }), 'by Sam Okoro')
  assert.equal(identityLine(id, { name: true, company: true, recipient: ' Bank X ' }), 'by Sam Okoro, Acme · for Bank X')
  assert.equal(identityLine({ name: '', company: 'Acme' }, { name: true, company: false, recipient: '' }), '') // ticked but empty
  assert.equal(shareText('body\n\n', 'f'), 'body\n\n---\n*f*\n')
})
