import assert from 'node:assert/strict'
import { test } from 'node:test'
import { report, silent, stateWord, turnsOf, whatGoes, type Cloud } from '../src/lib/cloud.ts'

const c: Cloud = { id: 'session_1', url: '', parent: 'p', folder: 'C:/a', title: 'Tests', state: 'working', at: 0, heard: 0, log: [{ who: 'user', text: 'Run the tests', at: 0 }] }

test('says what leaves the computer', () => {
  const code = { repo: 'github.com/me/app', branch: 'fix', changed: 2, ahead: 1 }
  assert.match(whatGoes(code, 'C:/a'), /github\.com\/me\/app, branch fix\. It won’t have 2 changed files and 1 commit that you haven’t pushed\./)
  assert.doesNotMatch(whatGoes({ ...code, changed: 0, ahead: 0 }, 'C:/a'), /won’t have/)
  assert.match(whatGoes({ ...code, ahead: null }, 'C:/a'), /may not be on GitHub/)
  assert.match(whatGoes({ ...code, repo: null }, 'C:/a'), /isn’t on GitHub, so it is packed and uploaded with its whole history, and with uncommitted changes/)
  assert.match(whatGoes(null, 'C:/a'), /no Git repository in C:\/a/)
})
test('shows what was reported, once', () => {
  const done = report(report(c, 'working', 'Half way', 10), 'done', 'Half way', 20)
  assert.deepEqual([done.state, done.heard, done.log.length], ['done', 20, 2])
  assert.deepEqual(turnsOf(done).map((t) => t.role), ['user', 'claude'])
})
test('stops saying that it works after an hour without news', () => {
  assert.equal(stateWord(c, 3_500_000), 'Working')
  assert.equal(stateWord(c, 3_700_000), 'No news')
  assert.equal(silent({ ...c, state: 'done' }, 9e9), false)
})
