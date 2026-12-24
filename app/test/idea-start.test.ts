import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitGoal, noteFromReply, titleFromReply } from '../src/lib/idea.ts'

test('splitGoal takes the AI goal line out of the reply', () => {
  const r = splitGoal('Goal: Clients book a meeting slot online by themselves\n\n# Booking page plan\n\n1. Pick a calendar tool')
  assert.equal(r.goal, 'Clients book a meeting slot online by themselves')
  assert.equal(r.rest, '# Booking page plan\n\n1. Pick a calendar tool')
})

test('splitGoal accepts bold markers and ignores a missing or unsafe goal', () => {
  assert.equal(splitGoal('**Goal:** Ship the page').goal, 'Ship the page')
  assert.equal(splitGoal('# Plan\n\nNo goal line here').goal, null)
  assert.equal(splitGoal('Goal: email {{EMAIL_1_ab}} weekly').goal, null)
  assert.equal(splitGoal('Goal: see https://example.com').goal, null)
})

test('noteFromReply names the note after the AI heading', () => {
  const rest = '# Booking page plan\n\n1. Pick a calendar tool'
  assert.deepEqual(noteFromReply('A booking page', rest), { title: 'Booking page plan', body: '# Booking page plan\n\n1. Pick a calendar tool\n' })
  assert.deepEqual(noteFromReply('Idea', 'Just steps'), { title: 'Idea', body: '# Idea\n\nJust steps\n' })
  assert.equal(titleFromReply('# {{EMAIL_1_x}} plan'), null)
})
