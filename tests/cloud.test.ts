import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bringing, kept, ownWord, report, reports, silent, stateWord, turnsOf, whatGoes, type Cloud } from '../src/lib/cloud.ts'

const c: Cloud = { id: 'session_1', url: '', parent: 'p', folder: 'C:/a', title: 'Tests', state: 'working', at: 0, heard: 0, log: [{ who: 'user', text: 'Run the tests', at: 0 }] }

test('says what leaves the computer', () => {
  const code = { repo: 'github.com/me/app', branch: 'fix', changed: 2, dirty: 1, ahead: 1 }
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
test('says of your own only what is known', () => {
  const own = { ...c, parent: undefined }, told = report(own, 'done', 'All pass', 10)
  assert.equal(ownWord(own, 9e9), 'In the cloud')
  assert.equal(ownWord(told, 20), 'Cloud: finished')
  assert.equal(ownWord({ ...told, state: 'working', log: [...told.log, { who: 'user', text: 'Again', at: 30 }] }, 40), 'In the cloud')
})
test('never drops your own for those of sessions', () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ ...c, id: `a${i}`, heard: 10 + i })), own = { ...c, id: 'mine', parent: undefined, heard: 1 }
  assert.deepEqual(kept([own, ...many], 2).map((x) => x.id), ['a4', 'a3', 'mine'])
})
test('a session reports on what it started, also after that became yours, and on its folder', () => {
  const s = { id: 'p', folder: 'D:/other' }
  assert.ok(reports(c, s) && reports({ ...c, parent: undefined, from: 'p' }, s) && reports({ ...c, parent: undefined }, { id: 'x', folder: 'c:/A' }))
  assert.ok(!reports({ ...c, parent: 'q' }, s))
})
test('brings nothing into a folder where it can’t switch the branch', () => {
  const code = { repo: null, branch: 'main', changed: 3, dirty: 0, ahead: 0 }
  assert.equal(bringing(code, 'C:/a', []).first, undefined)
  assert.match(bringing(code, 'C:/a', ['Fix', 'Docs']).text, /Now it is on main\. .*“Fix” and “Docs” work in this folder too/)
  assert.match(bringing({ ...code, dirty: 1 }, 'C:/a', []).first!, /Commit or stash your changes in C:\/a first \(1 file\)/)
  assert.match(bringing(null, 'C:/a', []).first!, /no Git repository/)
})
