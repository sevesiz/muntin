import assert from 'node:assert/strict'
import test from 'node:test'
import { runTool, within, type Window } from '../src/lib/tools.ts'
import type { Session } from '../src/lib/types.ts'

test('Claude can only point at files inside its folder', () => {
  assert.equal(within('C:\\dev\\app', 'c:\\Dev\\app\\src\\a.ts'), 'src/a.ts')
  assert.equal(within('C:/dev/app', './src/a.ts'), 'src/a.ts')
  for (const p of ['C:\\dev\\application\\a.ts', '../secret', 'src/../../x', '/etc/passwd', '~/.ssh/id', '', 'C:\\dev\\app'])
    assert.equal(within('C:\\dev\\app', p), null, p)
})
test('tools check what Claude sends', () => {
  const log: unknown[] = []
  const w = { sessions: [], busy: () => false, showFile: (...a: unknown[]) => log.push(a), openChanges() {}, addTodos: (t: unknown[]) => log.push(t.length), suggest: (_: Session, l: unknown[]) => log.push(l), notify() {} } as unknown as Window
  const s = { id: 'a', folder: 'C:/x' } as Session
  runTool(w, s, 'show_file', { path: 'a.ts', line: -3, note: 5 })
  assert.deepEqual(log.pop(), ['C:/x', 'a.ts', undefined, undefined])
  runTool(w, s, 'suggest_sessions', { sessions: [{ prompt: 'Do it', model: '--evil', worktree: 'yes' }, { title: 'no prompt' }, null] })
  const [one, ...rest] = log.pop() as { model?: string; worktree: boolean; title: string }[]
  assert.equal(rest.length, 0)
  assert.deepEqual([one!.model, one!.worktree, one!.title], [undefined, false, 'Do it'])
  assert.throws(() => runTool(w, s, 'add_todos', { items: 'x' }))
  assert.throws(() => runTool(w, s, 'delete_everything', {}))
})
