import assert from 'node:assert/strict'
import { test } from 'node:test'
import { within, zoneOf } from '../src/lib/hover.ts'

const pane = { left: 100, top: 50, right: 500, bottom: 250 }
test('the middle of a pane is as large as chosen', () => {
  assert.deepEqual(zoneOf(pane, 'middle', 50), { left: 200, top: 100, right: 400, bottom: 200 })
  assert.deepEqual(zoneOf(pane, 'middle', 100), pane)
  assert.deepEqual(zoneOf(pane, 'pane', 20), pane)
  assert.equal(zoneOf(pane, 'bar', 20).bottom, 88)
})
test('a margin around a box still belongs to it', () => {
  assert.ok(!within(pane, 90, 60))
  assert.ok(within(pane, 90, 60, 10))
})
