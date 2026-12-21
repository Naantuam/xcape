import { test } from 'node:test'
import assert from 'node:assert/strict'
import { titleFromIdea } from '../src/lib/idea.ts'
import { actionParts, actionPrompt, joinParts } from '../src/lib/purpose.ts'

test('short ideas keep their whole text as the title', () => {
  assert.equal(titleFromIdea('A referral scheme for existing clients'), 'A referral scheme for existing clients')
  assert.equal(titleFromIdea('fix login'), 'Fix login')
})

test('long ideas are cut at a natural break, never mid-phrase', () => {
  assert.equal(titleFromIdea('A booking page so clients can pick a meeting slot'), 'A booking page')
  assert.equal(titleFromIdea('Launch the Northwind website by March, with a booking page'), 'Launch the Northwind website by March')
  const long = titleFromIdea('Build an onboarding flow that walks new users through setup and billing in under five minutes')
  assert.equal(long, 'Build an onboarding flow')
  assert.equal(titleFromIdea('Pay vendors: Acme and Globex'), 'Pay vendors')
  assert.equal(titleFromIdea('a/b\\c*d?'), 'A b c d') // safe as a file name
})

test('a job sends the content once; content that only repeats the goal is not sent again', () => {
  const goal = 'A booking page so clients can pick a meeting slot'
  const dup = actionParts('plan', '  a booking page so clients  can pick a meeting slot ', goal)
  assert.equal(dup.content, '')
  assert.match(dup.instruction, /Draft a first step-by-step plan toward the workspace goal/)
  const own = actionParts('plan', 'Add prices to the booking page', goal)
  assert.equal(own.content, 'Add prices to the booking page')
  assert.equal(joinParts(own), `${own.instruction}\n\nAdd prices to the booking page`)
  assert.equal(actionPrompt('plan', 'x'), joinParts(actionParts('plan', 'x')))
})
