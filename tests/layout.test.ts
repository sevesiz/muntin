import assert from 'node:assert/strict'
import { test } from 'node:test'
import { even, grid, insertSlot, mainAndSide, moveLines, moveSlot, place, removeSlot, shape, slotsOf, validTree, type Tree } from '../src/lib/layout.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
const area = (t: Tree) => place(t).panes.reduce((n, p) => n + p.w * p.h, 0)
const pane = (t: Tree, slot: number) => place(t).panes.find((p) => p.slot === slot)!

test('every pane count from 1 to 16 fills the window with no gaps', () => {
  for (let n = 1; n <= 16; n++) { assert.deepEqual(slotsOf(grid(n)), Array.from({ length: n }, (_, i) => i)); near(area(grid(n)), 1) }
  assert.equal(shape(grid(4)), 'c(r(..)r(..))'); assert.equal(shape(grid(3)), 'c(r(..).)')
})
test('moving a line changes only the panes beside it and keeps minimum sizes', () => {
  const t = grid(16), line = place(t).lines.find((l) => l.dir === 'row')!
  const one = moveLines(t, [line], 0.4, 0.05)
  near(pane(one, 0).w, 0.4); near(pane(one, 1).w, 0.1); near(pane(one, 2).w, 0.25); near(pane(one, 4).w, 0.25); near(area(one), 1)
  near(pane(moveLines(t, [line], 0.9, 0.05), 1).w, 0.05)
  const all = place(t).lines.filter((l) => l.dir === 'row' && l.at === line.at)
  assert.equal(all.length, 4)
  const four = moveLines(t, all, 0.3, 0.05)
  for (const s of [0, 4, 8, 12]) near(pane(four, s).w, 0.3)
  near(pane(even(four, line.path), 0).w, 0.25)
})
test('panes can be split, moved and removed, and the rest fills in', () => {
  const t = insertSlot(grid(4), 0, 'right', 9)
  near(pane(t, 9).x, 0.25); near(pane(t, 0).w, 0.25); near(area(t), 1)
  const m = moveSlot(grid(4), 3, 0, 'top')
  near(pane(m, 3).y, 0); near(pane(m, 2).w, 1); near(area(m), 1); assert.equal(slotsOf(m).length, 4)
  const r = removeSlot(mainAndSide(), 0)!
  near(pane(r, 1).w, 1); near(area(r), 1); assert.equal(removeSlot(0, 0), null)
  assert.equal(moveSlot(grid(4), 1, 1, 'left') !== null, true)
})
test('many random moves never lose a pane or leave a gap', () => {
  let t: Tree = grid(9), seed = 7
  const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  for (let i = 0; i < 500; i++) {
    t = moveSlot(t, pick(9), pick(9), (['left', 'right', 'top', 'bottom'] as const)[pick(4)]!)
    assert.deepEqual([...slotsOf(t)].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.ok(Math.abs(area(t) - 1) < 1e-6); assert.ok(validTree(JSON.parse(JSON.stringify(t))))
  }
})
test('damaged saved layouts are refused', () => {
  for (const bad of [null, 16, -1, 'x', { dir: 'row', size: [1], kids: [0] }, { dir: 'row', size: [0.5, 0.5], kids: [0, 0] }, { dir: 'x', size: [0.5, 0.5], kids: [0, 1] }]) assert.equal(validTree(bad), false)
})
