import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clashes, edits, fileKey } from '../src/lib/clash.ts'
import type { Turn } from '../src/lib/types.ts'

const now = 1_800_000_000_000, min = 60_000
const edit = (file: string, ago: number, failed?: string): Turn => ({ id: `${file}${ago}`, role: 'claude', at: now - ago * min, end: now - ago * min, blocks: [{ t: 'diff', file, lines: [['+', 'x']], failed }] })
const s = (id: string, folder: string, ...turns: Turn[]) => ({ id, folder, turns })

test('a path within a folder and the full path are one file', () => {
  assert.equal(fileKey('C:\\dev\\App', 'src/a.ts'), fileKey('C:/dev/app/', 'C:\\dev\\app\\src\\A.ts'))
  assert.notEqual(fileKey('C:/dev/app', 'a.ts'), fileKey('C:/dev/other', 'a.ts'))
})
test('two sessions that change one file are reported once, the later one first', () => {
  const said = new Set<string>(), list = [s('a', 'C:/p', edit('x.ts', 5)), s('b', 'C:/p', edit('C:/p/x.ts', 1), edit('y.ts', 1))]
  assert.deepEqual(clashes(list, now, said), [{ id: 'b', other: 'a', path: 'C:/p/x.ts' }])
  assert.deepEqual(clashes(list, now, said), [])
})
test('worktrees, failed edits, old edits and one session by itself are fine', () => {
  const none = (...list: Parameters<typeof clashes>[0]) => assert.deepEqual(clashes(list, now, new Set()), [])
  none(s('a', 'C:/p', edit('x.ts', 1)), s('b', 'C:/p/.claude/worktrees/w', edit('x.ts', 1)))
  none(s('a', 'C:/p', edit('x.ts', 1)), s('b', 'C:/p', edit('x.ts', 1, 'not found')))
  none(s('a', 'C:/p', edit('x.ts', 40)), s('b', 'C:/p', edit('x.ts', 1)))
  none(s('a', 'C:/p', edit('x.ts', 12)), s('b', 'C:/p', edit('x.ts', 9)))
  none(s('a', 'C:/p', edit('x.ts', 1)), s('a', 'C:/p', edit('x.ts', 0)))
})
test('only the end of a long conversation is read', () => {
  assert.deepEqual([...edits(s('a', 'C:/p', edit('old.ts', 90), edit('new.ts', 3)), now - 20 * min).keys()], ['c:/p/new.ts'])
})
