import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recentTurns, noteText, notePrompt } from '../src/lib/chatContext.ts'

test('recent turns: oldest first, last N only, job turns as their label, no app errors', () => {
  const msgs = [
    { role: 'user' as const, text: 'old', label: undefined },
    { role: 'user' as const, text: 'Turn this into a plan…\n\n<the whole note>', label: 'Plan this · whole note' },
    { role: 'assistant' as const, text: '# Plan\n1. Step' },
    { role: 'user' as const, text: 'can we add tickets?' },
    { role: 'assistant' as const, text: '⚠️ Couldn’t reach the model.' },
    { role: 'assistant' as const, text: '**Offline echo** — no AI was contacted.' },
  ]
  assert.deepEqual(recentTurns(msgs, 3), [
    { role: 'user', content: '[Plan this · whole note]' },
    { role: 'assistant', content: '# Plan\n1. Step' },
    { role: 'user', content: 'can we add tickets?' },
  ])
  assert.match(recentTurns([{ role: 'assistant', text: 'x'.repeat(50) }], 6, 10)[0].content, /^x{10}\n…\(cut for length\)$/)
})

test('note context is capped and labelled', () => {
  assert.equal(noteText('   '), '')
  assert.match(noteText('y'.repeat(30), 20), /cut for length/)
  assert.match(notePrompt('Booking page', 'body'), /"Booking page"[\s\S]*---\nbody\n---/)
})
