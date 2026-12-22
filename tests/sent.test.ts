import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrived } from '../src/lib/sent.ts'

const at = (since = 100) => ({ since, done: new Set<string>() })
test('a sent message leaves once, however often the transcript is read', () => {
  const w = at(), old = { id: 'a', at: 50, text: 'yes' }, now = { id: 'b', at: 101, text: 'yes' }
  assert.deepEqual(arrived(['yes'], [old], w), ['yes'])
  assert.deepEqual(arrived(['yes', 'more'], [old, now], w), ['more'])
  assert.deepEqual(arrived(['more'], [old, now], w), ['more'])
  assert.deepEqual(arrived(['more'], [now, { id: 'c', at: 102, text: 'more' }], w), [])
})
test('messages that arrive as one leave together', () => {
  assert.deepEqual(arrived(['one', 'two', 'three'], [{ id: 'a', at: 100, text: 'one\n\ntwo' }], at()), ['three'])
  // Changed on the way, such as a picture: it still counts as the first one.
  assert.deepEqual(arrived(['C:\\a.png', 'two'], [{ id: 'a', at: 100, text: '[Image #1]' }], at()), ['two'])
  assert.deepEqual(arrived(['yes', 'ye'], [{ id: 'a', at: 100, text: 'yes, ye' }], at()), ['ye'])
})
