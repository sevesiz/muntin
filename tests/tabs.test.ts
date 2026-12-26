import assert from 'node:assert/strict'
import test from 'node:test'
import { grid, SLOTS, slotsOf } from '../src/lib/layout.ts'
import { isEmpty, putIn, takeOut } from '../src/lib/tabs.ts'

const s = (id: string) => ({ kind: 'session', id }), file = { kind: 'file', id: 'a' }
const of = (n: number, cells: ({ kind: string; id: string } | null)[], at = 0) => ({ tree: grid(n), cells: Array.from({ length: SLOTS }, (_, i) => cells[i] ?? null), at })
const shown = (l: ReturnType<typeof of>) => slotsOf(l.tree).map((i) => l.cells[i]?.id ?? null)

test('takes sessions out of a tab, and only sessions', () => {
  const l = takeOut(of(4, [s('a'), s('b'), file, s('c')], 1), ['a', 'b'])
  assert.deepEqual(shown(l), ['a', 'c'])
  assert.ok(slotsOf(l.tree).includes(l.at))
  const last = takeOut(of(1, [s('a')]), ['a'])
  assert.ok(isEmpty(last) && slotsOf(last.tree).length === 1)
})
test('adds sessions to empty panes first, and keeps the pane in use', () => {
  const two = of(2, [s('a'), null])
  assert.deepEqual(putIn(two, [s('b')]), { ...two, cells: of(2, [s('a'), s('b')]).cells })
  assert.deepEqual(putIn(of(2, [s('a'), null, s('b')]), [s('b')])!.cells.filter(Boolean), [s('a'), s('b')])
  const more = putIn(of(3, [s('a'), null, s('b')], 2), [s('c'), s('d')])!
  assert.deepEqual(shown(more), ['a', 'b', 'c', 'd'])
  assert.equal(more.cells[more.at]!.id, 'b')
})
test('a full tab takes no more', () => {
  const full = of(SLOTS, Array.from({ length: SLOTS }, (_, i) => s(`${i}`)))
  assert.equal(putIn(full, [s('x')]), null)
})
