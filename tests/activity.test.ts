import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activity } from '../src/lib/activity.ts'
import type { Block, Session } from '../src/lib/types.ts'

const tool = (arg: string, result = 'Done'): Block => ({ t: 'tool', name: 'Bash', arg, result })
const of = (...turns: [string, Block[]][]) => ({ turns: turns.map(([role, blocks], i) => ({ id: String(i), role, blocks })) }) as unknown as Session

test('shows the last thing Claude said and only the work after it', () => {
  const a = activity(of(['user', [{ t: 'p', text: 'go' }]], ['claude', [tool('old'), { t: 'p', text: 'Now I’ll **run** the `tests`.' }, tool('one'), tool('two', 'Running')]], ['note', [{ t: 'p', text: 'A task finished' }]]))
  assert.equal(a.said, 'Now I’ll run the tests.')
  assert.deepEqual(a.log.map((l) => [l.arg, l.state]), [['one', 'Done'], ['two', 'Running']])
})
test('an answered message is not mistaken for the current work', () => {
  assert.deepEqual(activity(of(['claude', [{ t: 'p', text: 'Finished.' }]], ['user', [{ t: 'p', text: 'next' }]])), { said: '', log: [] })
})
