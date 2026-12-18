// Demo polish — export helpers + the welcome note's promise.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine, defaultSettings } from '../../engine/src/index.ts'
import { labelPlaceholders, countHidden, exportPath, exportFooter } from '../src/lib/exportDoc.ts'

const SAMPLE =
  'Plan the launch of our payroll app for Northwind Bank. Their CTO is jane.doe@example.com and the staging server is 10.20.30.40. I\'ll send the pricing deck by Friday.'

test('the welcome-note sample really hides the email and the server', () => {
  const r = new Engine(defaultSettings('general')).prepareForSend(SAMPLE)
  assert.equal(r.blocked, false)
  assert.ok(r.redacted)
  assert.doesNotMatch(r.redacted!, /jane\.doe@example\.com/)
  assert.doesNotMatch(r.redacted!, /10\.20\.30\.40/)
  assert.ok(countHidden(r.redacted!) >= 2)
})

test('share-safe round trip: no real values, readable labels, no raw placeholders', () => {
  const engine = new Engine(defaultSettings('general'))
  const note = `# Launch\n\nEmail jane.doe@example.com about 10.20.30.40.\n\n\`\`\`mermaid\nflowchart LR\n  A[jane.doe@example.com] --> B[10.20.30.40]\n\`\`\`\n`
  const r = engine.prepareForSend(note)
  const safe = labelPlaceholders(r.redacted!)
  assert.doesNotMatch(safe, /jane\.doe|10\.20\.30\.40/)
  assert.doesNotMatch(safe, /\{\{/)
  assert.match(safe, /«[A-Z ]+ \d+»/)
  assert.match(safe, /```mermaid/) // diagram survives
})

test('labelPlaceholders: multi-word types and whitespace', () => {
  assert.equal(labelPlaceholders('{{CLIENT_1_a3f9}} and {{ API_KEY_2_bb01 }}'), '«CLIENT 1» and «API KEY 2»')
  assert.equal(labelPlaceholders('no placeholders'), 'no placeholders')
})

test('countHidden counts distinct values', () => {
  assert.equal(countHidden('{{A_1_aa}} {{A_1_aa}} {{B_2_bb}}'), 2)
})

test('exportPath goes to exports/, never the source path', () => {
  assert.equal(exportPath('startup/plan.md', true, '2026-12-18'), 'exports/plan (share-safe) 2026-12-18.md')
  assert.equal(exportPath('Welcome.md', false, '2026-12-18'), 'exports/Welcome (copy) 2026-12-18.md')
})

test('footer is date-only — no identity', () => {
  assert.equal(exportFooter(false, 0, '2026-12-18'), 'Exported 2026-12-18')
  assert.equal(exportFooter(true, 1, '2026-12-18'), 'Share-safe copy · 1 sensitive value replaced · 2026-12-18')
  assert.doesNotMatch(exportFooter(true, 3, '2026-12-18'), /@|by /i)
})
