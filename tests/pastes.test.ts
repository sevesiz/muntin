import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blocksOf, fill, fold, folds, hold, keystrokes, mark, pieces, plain, saidIn, tokens } from '../src/lib/pastes.ts'

const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')
test('a long paste stands as one line and comes back whole', () => {
  assert.deepEqual([folds(lines(3)), folds(lines(4)), folds('x'.repeat(801))], [false, true, true])
  const held: string[] = [], a = hold(held, lines(30)), draft = `Look at ${a} and tell me`
  assert.equal(a, '[Pasted text #1, 30 lines]')
  assert.equal(hold(held, lines(30)), a)
  assert.equal(plain(fill(draft, held)), `Look at ${lines(30)} and tell me`)
  assert.equal(fold(fill(draft, held), held), draft)
  assert.equal(tokens(draft, held)[0]!.from, 8)
  assert.equal(fill('[Pasted text #7, 2 lines]', held), '[Pasted text #7, 2 lines]')
})
test('typed text never looks like a paste to Claude Code, and nothing gets lost', () => {
  const typed = `${lines(11)}\n\n${'가'.repeat(1500)}\n`, all = keystrokes(typed + mark(lines(9)) + '\nend')
  assert.equal(all.join(''), `${typed}${lines(9)}\nend`)
  assert.deepEqual(all.filter(folds), [lines(9)])
})
test('only the pasted part of a message is folded', () => {
  const b = blocksOf(`Fix this:\n\n${mark(lines(30))}\nthanks`)
  assert.deepEqual(b.map((x) => x.t === 'p' && !!x.pasted), [false, true, false])
  assert.equal(pieces(saidIn({ id: 'a', role: 'user', blocks: b }))[1]!.pasted, true)
  assert.deepEqual(blocksOf(mark(lines(6))), [{ t: 'p', text: lines(6) }])
  assert.equal(blocksOf(mark(lines(60))).length, 1)
})
