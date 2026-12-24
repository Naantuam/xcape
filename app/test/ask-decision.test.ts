import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decisionContent } from '../src/lib/purpose.ts'

const item = { id: 'a', text: 'Send Dana the price list', due: '2026-12-25', time: '15:00' }
const others = [
  item && { ...item, status: 'open' },
  { id: 'b', text: 'Draft booking copy', due: '2026-12-24', status: 'open' },
  { id: 'c', text: 'Launch page', due: '2027-01-10', status: 'open' },
  { id: 'd', text: 'Old done thing', due: '2026-12-25', status: 'done' },
]

test('decisionContent lists the decision and only open items due nearby', () => {
  assert.equal(
    decisionContent(item, others),
    'Decision: Send Dana the price list (due 2026-12-25 15:00)\nAlso due within 3 days:\n- Draft booking copy (due 2026-12-24)',
  )
})

test('decisionContent handles an empty week and an undated decision', () => {
  assert.equal(decisionContent(item, [others[2]]), 'Decision: Send Dana the price list (due 2026-12-25 15:00)\nNothing else is due within 3 days.')
  assert.equal(decisionContent({ id: 'x', text: 'Pick a tool', due: '' }, others), 'Decision: Pick a tool (due no date yet)')
})
