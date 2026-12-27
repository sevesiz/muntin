import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointed, readMenu, standsFor } from '../src/lib/menus.ts'

const lines = (s: string) => ['▔'.repeat(40), ...s.split('\n')]
test('the choices of the rewind menu are read with what they would do', () => {
  const m = readMenu(lines(`  Rewind

  Restore to the point before you sent this message:

  │ EDIT two
  │ (8s ago)

  The conversation goes back to before this message.
  The code will be restored -1 in two.txt.

  ❯ 1. Restore code and conversation
    2. Restore conversation
    3. Never mind

  ⚠ Restored files go back whole.

  enter to confirm · esc to go back`))
  assert.ok(m)
  assert.deepEqual(m.options, ['Restore code and conversation', 'Restore conversation', 'Never mind'])
  assert.ok(m.notes.includes('The code will be restored -1 in two.txt.') && m.notes.includes('⚠ Restored files go back whole.'))
})
test('a resumed session draws the border another way', () => {
  const m = readMenu(['─'.repeat(40), '  Rewind', '', '  ❯ 1. Restore conversation', '    2. Never mind', '', '  enter to confirm · esc to go back'])
  assert.deepEqual(m && [m.title, m.options], ['Rewind', ['Restore conversation', 'Never mind']])
})
test('a line that was cut short still stands for its message', () => {
  assert.equal(pointed(['   a', ' ❯ b  c ']), 'b  c')
  assert.ok(standsFor('Write a story about…', 'Write a story\nabout a lighthouse') && standsFor('hi', 'hi') && !standsFor('hi', 'hi there') && !standsFor('…', 'x'))
})
