import assert from 'node:assert/strict'
import { test } from 'node:test'
import { control, keys, mod } from '../src/lib/system.ts'

test('a shortcut is named the way the system does', () => {
  assert.equal(keys('Ctrl Shift D', false), 'Ctrl Shift D')
  assert.deepEqual(['Ctrl K', 'Ctrl Shift D', 'Ctrl Enter', 'Ctrl M', 'Ctrl `'].map((k) => keys(k, true)), ['⌘K', '⇧⌘D', '⌘↩', '⌃M', '⌃`'])
})
test('on a Mac, Ctrl stays with the terminal except where macOS needs Command', () => {
  const e = (key: string, code: string, k: 'ctrlKey' | 'metaKey') => ({ key, code, ctrlKey: false, metaKey: false, [k]: true })
  assert.ok(mod(e('k', 'KeyK', 'ctrlKey'), false) && !mod(e('k', 'KeyK', 'ctrlKey'), true) && mod(e('k', 'KeyK', 'metaKey'), true))
  assert.deepEqual([e('Tab', 'Tab', 'ctrlKey'), e('`', 'Backquote', 'ctrlKey'), e('m', 'KeyM', 'ctrlKey'), e('k', 'KeyK', 'ctrlKey')].map((x) => control(x, true)), [true, true, true, false])
  assert.equal(control(e('m', 'KeyM', 'metaKey'), false), false)
})
