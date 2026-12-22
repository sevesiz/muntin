import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromFile, toFile } from '../src/lib/portable.ts'

const now = { palette: 'muntin', textSize: 16, codex: true, prompts: [], popups: { needs: true, reply: true }, pinned: ['a'], options: { a: {} } }
test('what belongs to this computer stays out of the file', () => {
  assert.deepEqual(Object.keys(JSON.parse(toFile(now))), ['palette', 'textSize', 'codex', 'prompts', 'popups'])
  assert.deepEqual(fromFile('{"pinned":["b"]}', now), {})
})
test('a file edited by hand can only set values that make sense', () => {
  assert.deepEqual(fromFile('{"palette":"nope","textSize":"big","codex":false,"prompts":[{"name":"a","text":"b","x":1},3],"popups":{"reply":false,"needs":1},"later":1}', now, { palette: ['muntin', 'nord'] }),
    { codex: false, prompts: [{ name: 'a', text: 'b' }], popups: { needs: true, reply: false } })
  assert.throws(() => fromFile('{', now))
  assert.throws(() => fromFile('[]', now))
})
