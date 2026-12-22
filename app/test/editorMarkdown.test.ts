// The rich editor must keep notes as faithful Markdown on disk.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MarkdownManager } from '@tiptap/markdown'
import { flattenExtensions } from '@tiptap/core'
import { baseExtensions, looksLikeMarkdown, stripAutolinks, tidyMarkdown } from '../src/lib/editorExtensions.ts'
import { SEED } from '../src/lib/seed.ts'

const mm = new MarkdownManager({ extensions: flattenExtensions(baseExtensions()) })
const roundTrip = (md: string) => tidyMarkdown(mm.serialize(stripAutolinks(mm.parse(md))))

const textLines = (md: string) => md.split('\n').filter((l) => l.trim() !== '')

test('seed notes keep every line of text, in order (blank-line spacing may normalise)', () => {
  for (const [path, md] of Object.entries(SEED)) {
    assert.deepEqual(textLines(roundTrip(md)), textLines(md), `${path} text changed on round trip`)
  }
})

test('saving is stable: a second load → save changes nothing', () => {
  for (const [path, md] of Object.entries(SEED)) {
    const once = roundTrip(md)
    assert.equal(roundTrip(once), once, `${path} not stable`)
  }
})

test('formatting, tasks, lists, quotes, code and mermaid round-trip', () => {
  const md = [
    '# Plan', '', 'Ship the **redact** → *structure* pipe. See [docs](https://example.com) and `code`.', '',
    '```mermaid', 'flowchart LR', '  A[Idea] --> B[Plan]', '```', '',
    '- [x] Done item', '- [ ] Open item', '', '1. First', '2. Second', '   - nested', '', '> A quote', '',
  ].join('\n')
  assert.equal(roundTrip(md), tidyMarkdown(md))
})

test('a table stays a valid table (cells kept, column padding may change)', () => {
  const out = roundTrip('| Name | Role |\n| --- | --- |\n| Jane | CTO |\n')
  assert.match(out, /^\| Name \| Role \|$/m)
  assert.match(out, /^\| Jane \| CTO\s*\|$/m)
  assert.doesNotMatch(out, /\n{3,}/)
})

test('pasted **bold** text becomes a bold mark', () => {
  const doc = mm.parse('**AI · Offline echo (no network):**')
  const text = doc.content?.[0]?.content?.[0]
  assert.equal(text?.text, 'AI · Offline echo (no network):')
  assert.ok(text?.marks?.some((m) => m.type === 'bold'))
})

test('looksLikeMarkdown: converts Markdown, leaves plain prose alone', () => {
  for (const md of ['**AI · Offline echo (no network):**', '# Title', '- item', '- [ ] task', '> quote', '[a](https://x.y)', '```\ncode\n```'])
    assert.ok(looksLikeMarkdown(md), md)
  for (const plain of ['Just a normal sentence.', 'Price is 5 * 3 = 15', 'email me at a@b.co'])
    assert.ok(!looksLikeMarkdown(plain), plain)
})

test('tidyMarkdown keeps blank lines inside code fences', () => {
  const md = '```\na\n\n\n\nb\n```\n'
  assert.equal(tidyMarkdown(md), md)
})

test('bare emails and URLs are not turned into links; written links are kept', () => {
  const md = 'Mail jane.doe@example.com or see https://example.com and [the docs](https://example.com/docs).\n'
  assert.equal(roundTrip(md), md)
})

test('images keep their Markdown on save (captures and others)', () => {
  const md = '# Notes\n\n![Screenshot 2026-12-22 10:15](xcape-att:a1b2c3d4e5f6a1b2c3)\n\n![logo](https://example.com/x.png)\n'
  const out = roundTrip(md)
  assert.match(out, /!\[Screenshot 2026-12-22 10:15\]\(xcape-att:a1b2c3d4e5f6a1b2c3\)/)
  assert.match(out, /!\[logo\]\(https:\/\/example\.com\/x\.png\)/)
  assert.equal(roundTrip(out), out)
})
