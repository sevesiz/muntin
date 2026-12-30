import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ago, alertOf, mentions, merge, pictureOf, replyOf, rowOf, sorted, talkOf, version, wantOf } from '../src/lib/phone.ts'
import { apart } from '../src/lib/exchange.ts'
import type { Block, Session, Turn } from '../src/lib/types.ts'

const turn = (id: string, role: Turn['role'], ...blocks: Block[]): Turn => ({ id, role, blocks })
const p = (text: string): Block => ({ t: 'p', text })
const session = (turns: Turn[], more: Partial<Session> = {}) => ({ id: 's', title: 'Work', folder: 'C:\\dev\\app', files: [], status: 'idle', turns, ...more }) as unknown as Session
const talk = (n: number) => Array.from({ length: n }, (_, i) => [turn(`u${i}`, 'user', p(`ask ${i}`)), turn(`c${i}`, 'claude', p(`say ${i}`))]).flat()

test('sessions that wait come first, then those that work', () => {
  const row = (id: string, status: string, busy: boolean) => rowOf(session(talk(1), { id, status: status as Session['status'] }), [], busy, { last: '', now: '' })
  assert.deepEqual(sorted([row('a', 'idle', false), row('b', 'working', true), row('c', 'waiting', true)]).map((r) => [r.id, r.state]), [['c', 'needs'], ['b', 'working'], ['a', 'done']])
})
test('what a session waits for', () => {
  const waits = (...blocks: Block[]) => wantOf(session(talk(1), { status: 'waiting', ask: turn('a', 'claude', ...blocks) as Session['ask'] }))
  assert.equal(wantOf(session(talk(1))), undefined)
  assert.deepEqual(waits({ t: 'ask', command: 'npm test', reason: 'Runs it' }), { kind: 'command', text: 'npm test', request: '' })
  assert.equal(waits()!.kind, 'other')
})
test('an answer from the phone fits only the request that it was given for', () => {
  const s = (...blocks: Block[]) => session(talk(1), { status: 'waiting', ask: { request: 'r1', blocks } }), ask: Block = { t: 'ask', command: 'npm test', reason: '' }
  const run = s({ t: 'diff', file: 'a.ts', lines: [['+', 'x']] }, ask)
  assert.equal(wantOf(run, true)!.blocks!.length, 2, 'all of what is asked is shown')
  assert.deepEqual(replyOf(run, { request: 'r1', allow: true }), { allow: true, block: ask })
  assert.throws(() => replyOf(run, { request: 'r0', allow: true }))
  assert.throws(() => replyOf(run, { allow: true }))
  assert.throws(() => replyOf(run, { request: 'r1', allow: 'yes' }))
  assert.throws(() => replyOf(session(talk(1)), { request: '', allow: true }))
  // What can't be shown whole, or needs the computer's screen, isn't allowed from afar.
  const long = s({ t: 'code', lang: 'a', text: 'x'.repeat(70_000) }, ask)
  assert.deepEqual([wantOf(long, true)!.only, wantOf(long, true)!.blocks], ['long', undefined])
  assert.throws(() => replyOf(long, { request: 'r1', allow: true }))
  assert.throws(() => replyOf(s({ ...ask, here: true }), { request: 'r1', allow: true }))
  const plan = s({ t: 'plan', text: 'Do it', auto: true })
  assert.deepEqual(replyOf(plan, { request: 'r1', mode: 'default' }), { mode: 'default' })
  assert.throws(() => replyOf(plan, { request: 'r1', mode: 'auto' }))
  assert.match((replyOf(plan, { request: 'r1', change: 'less' }) as { no: string }).no, /less$/)
  const two = s({ t: 'question', questions: [{ question: 'A?', options: [] }, { question: 'B?', options: [], optional: true }] })
  assert.deepEqual(replyOf(two, { request: 'r1', answers: { 'A?': 'x', 'B?': '', 'C?': 'more' } }), { answers: { 'A?': 'x', 'B?': '' } })
  assert.throws(() => replyOf(two, { request: 'r1', answers: { 'B?': 'x' } }))
})
test('a phone is told only what still holds, and nothing of what was said', () => {
  const ask = (request: string, ...blocks: Block[]) => ({ request, blocks }), run: Block = { t: 'ask', command: 'rm secret.txt', reason: '' }
  const s = session(talk(1), { status: 'waiting', ask: ask('r1', run), asks: [ask('r2', run)] })
  assert.deepEqual(alertOf(s, 'needs', 'r1'), { title: 'Work', body: 'Asks for permission.', needs: true })
  assert.ok(alertOf(s, 'needs', 'r2'))
  assert.equal(alertOf(s, 'needs', 'r0'), undefined)
  assert.equal(alertOf(s, 'reply'), undefined)
  assert.equal(alertOf(session(talk(1)), 'needs', 'r1'), undefined)
  assert.deepEqual(alertOf(session(talk(1)), 'reply'), { title: 'Work', body: 'Is done.', needs: false })
  assert.equal(alertOf(session(talk(1), { queued: ['next'] }), 'reply'), undefined)
})
test('only what is new goes to the phone, and it fits what is there', () => {
  const s = session(talk(20)), first = talkOf(s, false, 12)
  assert.equal(first.list.length, 12)
  assert.equal(first.more, true)
  s.turns.at(-1)!.blocks.push(p('and more'))
  s.turns.push(turn('u20', 'user', p('next')))
  const next = talkOf(s, true, 12, first.list.at(-1)!.id), both = merge(first.list, next)
  assert.equal(next.list.length, 2)
  assert.deepEqual([both.length, both.at(-2)!.rest[0]!.blocks.length, both.at(-1)!.id], [13, 2, 'u20'])
  // After a rewind, the last exchange that the phone knows is gone.
  s.turns = s.turns.slice(0, 10)
  const again = talkOf(s, false, 12, both.at(-1)!.id)
  assert.equal(again.since, undefined)
  assert.equal(merge(both, again).length, 5)
})
test('pictures and long output stay on the computer', () => {
  const tool: Block = { t: 'tool', name: 'Read', arg: 'a.png', result: 'Done', output: 'x'.repeat(9000), images: ['data:image/png;base64,AAAA'] }
  const s = session([{ ...turn('u', 'user', p('look')), images: ['data:image/png;base64,BBBB'] }, turn('c', 'claude', p('Looking'), tool)]), e = talkOf(s, false, 5).list[0]!, b = e.rest[0]!.blocks[1]!
  assert.ok(b.t === 'tool' && b.output!.length === 4000)
  assert.deepEqual([e.ask!.images, b.images], [['u.0'], ['1.0']])
  assert.equal(pictureOf(s, 'c', '1.0'), 'data:image/png;base64,AAAA')
  assert.equal(pictureOf(s, 'u', 'u.0'), 'data:image/png;base64,BBBB')
  assert.equal(pictureOf(s, 'c', '0.0'), undefined)
  assert.equal(tool.images!.length, 1)
})
test('a version changes with the last words and the state', () => {
  const s = session(talk(2)), a = version(s)
  s.turns.at(-1)!.blocks.push(p('x'))
  const b = version(s)
  s.status = 'waiting'
  assert.equal(new Set([a, b, version(s)]).size, 3)
})
test('a file has to be named in full', () => {
  const s = session([turn('c', 'claude', p('See `docs/plan.md`, src\\Main.ts:4 and .env.example. The environment is C:/x/shots/one.png.'), { t: 'sent', files: ['D:\\out\\chart.pdf'] })], { files: ['src/used.ts'] })
  for (const n of ['docs/plan.md', 'plan.md', 'src/main.ts', '.env.example', 'one.png', 'C:\\x\\shots\\one.png', 'D:\\out\\chart.pdf', 'src/used.ts']) assert.ok(mentions(s, n), n)
  for (const n of ['.env', 'env', 'lan.md', 'plan.m', 'plan', 'secret.txt', 'ex', '']) assert.ok(!mentions(s, n), n)
})
test('times are short', () => assert.deepEqual([10, 5 * 60, 7200, 200_000].map((s) => ago(1, s * 1000 + 1)), ['now', '5 min', '2 h', '2 d']))

test('says whether a sent message can still be taken back', () => {
  const s = session(talk(1), { status: 'running', queued: ['next'] }), was = talkOf(s, true, 5)
  assert.deepEqual([was.queued, was.waits], [['next'], false])
  s.waiting = 1
  const now = talkOf(s, true, 5)
  assert.equal(now.waits, true)
  assert.notEqual(now.v, was.v)
})
test('pictures are said to be there, without where they are kept', () => {
  const at = 'C:\\Users\\me\\Temp\\muntin-images\\', both = `Look at\nthis\n${at}a-1.png\n${at}b-2.jpg`
  assert.deepEqual(apart(both), { text: 'Look at\nthis', pictures: ['a-1.png', 'b-2.jpg'] })
  assert.deepEqual(apart(`${at}a-1.png`), { text: '', pictures: ['a-1.png'] })
  const s = session([turn('u', 'user', p('Look'), p(`${at}a-1.png`))], { status: 'running', queued: [both, `${at}a-1.png`] })
  assert.deepEqual(talkOf(s, true, 5).queued, ['Look at\nthis\n2 images attached', 'Image attached'])
  assert.equal(rowOf(s, [], true, { last: '', now: '' }).asked, 'Look')
})
test('only what runs on the computer can be stopped from the phone', () => {
  assert.equal(talkOf(session(talk(1), { status: 'running' }), true, 5).stops, true)
  assert.equal(talkOf(session(talk(1)), true, 5).stops, undefined)
  assert.equal(talkOf(session(talk(1), { status: 'running', cloud: { url: '', word: '' } }), true, 5).stops, undefined)
})
