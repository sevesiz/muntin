import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changed, exchanges, isReport, gist, parts, span, stages, tally } from '../src/lib/exchange.ts'
import { Transcript } from '../src/lib/transcript.ts'
import type { Block, Turn } from '../src/lib/types.ts'

const p = (text: string): Block => ({ t: 'p', text })
const run = (name: string, arg = 'x', result = 'Done'): Block => ({ t: 'tool', name, arg, result })
const turn = (id: string, role: Turn['role'], ...blocks: Block[]): Turn => ({ id, role, blocks })

test('each question holds what followed it', () => {
  const e = exchanges([turn('0', 'claude', p('cut')), turn('1', 'user', p('a')), turn('2', 'claude', p('A')), turn('3', 'note', p('n')), turn('4', 'user', p('b'))])
  assert.deepEqual(e.map((x) => [x.ask?.id, x.rest.map((t) => t.id).join()]), [[undefined, '0'], ['1', '2,3'], ['4', '']])
})
test('an exchange that did not change is the same object', () => {
  const a = turn('1', 'user', p('a')), b = turn('2', 'claude', p('A')), c = turn('3', 'user', p('b'))
  const one = exchanges([a, b, c]), two = exchanges([a, b, c, turn('4', 'claude', p('B'))], one)
  assert.equal(two[0], one[0]); assert.notEqual(two[1], one[1])
})
test('the answer is what comes after the last work, even past a note', () => {
  const x = parts([turn('1', 'claude', p('Looking'), run('Read'), p('It runs in the background')), turn('2', 'note', p('A task finished')), turn('3', 'claude', p('All good'))])
  assert.deepEqual([x.steps.length, x.answer.map((b) => b.t === 'p' && b.text), x.notes], [2, ['It runs in the background', 'All good'], ['A task finished']])
  const y = parts([turn('1', 'claude', p('Starting'), run('Bash', 'x', 'Running'))])
  assert.deepEqual([y.steps.length, y.answer.length], [2, 0])
})
test('what Claude said on the way stands between the work', () => {
  const x = parts([turn('1', 'claude', p('Looking'), run('Read'), run('Bash')), turn('2', 'note', p('A task finished')), turn('3', 'claude', p('Found it'), run('Edit'), p('Done'))])
  assert.deepEqual(stages(x.steps).map((s) => ('said' in s ? s.said.map((b) => b.t === 'p' && b.text) : tally(s.work))), [['Looking'], '1 read, 1 command', ['Found it'], '1 edit'])
  assert.deepEqual(stages([]), [])
})
test('a request that waits stays in view', () => {
  const ask: Block = { t: 'ask', command: 'npm test', reason: '' }
  assert.equal(parts([turn('1', 'claude', run('Read'), ask)]).answer.length, 1)
  assert.equal(parts([turn('1', 'claude', run('Read'), { ...ask, answer: 'once' }, p('ok'))]).steps.length, 2)
})
test('work is counted, and files are listed once', () => {
  const steps: Block[] = [run('Bash'), run('Bash', 'x', 'Failed'), run('Read'), { t: 'diff', file: 'a.ts', lines: [['+', '1'], ['-', '2']] }, { t: 'diff', file: 'a.ts', lines: [['+', '3']] }, { t: 'diff', file: 'b.ts', lines: [], failed: 'no' }]
  assert.equal(tally(steps), '2 commands, 1 read, 3 edits, 2 failed')
  assert.deepEqual(changed(steps), [{ file: 'a.ts', add: 2, del: 1 }])
})
test('short forms', () => {
  assert.equal(gist([p('Intro'), p('**It works**, see `x`')]), 'It works, see x')
  assert.deepEqual([span(200), span(42_000), span(300_000), span(3_900_000)], ['', '42 s', '5 min', '1 h 5 min'])
})
test('a summarized conversation keeps every earlier message', () => {
  const t = new Transcript('C:\\a'), at = '2026-12-22T01:00:00Z'
  t.feed([
    { type: 'user', uuid: '1', parentUuid: null, timestamp: at, message: { content: 'first' } }, { type: 'assistant', uuid: '2', parentUuid: '1', timestamp: at, message: { content: [{ type: 'text', text: 'one' }] } },
    { type: 'system', subtype: 'compact_boundary', uuid: '3', parentUuid: null }, { type: 'user', uuid: '4', parentUuid: '3', isCompactSummary: true, message: { content: 'This session is being continued' } },
    { type: 'user', uuid: '5', parentUuid: '4', message: { content: 'second' } },
  ])
  const e = exchanges(t.turns)
  assert.deepEqual(e.map((x) => x.ask?.blocks[0]), [p('first'), p('second')])
  assert.equal(parts(e[0]!.rest).compacted, true); assert.equal(e[0]!.ask!.at, Date.parse(at))
})

test('a report begins an exchange of its own, only where asked', () => {
  const t = [turn('1', 'user', p('go')), turn('2', 'claude', p('Sent.')), turn('3', 'note', p('Report: A finished')), turn('4', 'claude', p('A is done.')), turn('5', 'note', p('Interrupted'))]
  assert.equal(exchanges(t).length, 1)
  const e = exchanges(t, [], true)
  assert.deepEqual(e.map((x) => [x.id, x.rest.map((r) => r.id)]), [['1', ['2']], ['3', ['3', '4', '5']]])
  assert.ok(isReport(e[1]!.rest[0]) && !isReport(t[4]))
})
