import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mark } from '../src/lib/pastes.ts'
import { diffLines, readPrompt, Transcript } from '../src/lib/transcript.ts'

const user = (uuid: string, parentUuid: string | null, content: unknown, more = {}) => ({ type: 'user', uuid, parentUuid, message: { content }, ...more })
const claude = (uuid: string, parentUuid: string, ...content: object[]) => ({ type: 'assistant', uuid, parentUuid, message: { content } })
const text = (t: string) => ({ type: 'text', text: t })
const feed = (...rows: object[]) => { const t = new Transcript('C:\\dev\\app'); t.feed(rows); return t }

test('reply lines join into one turn, and results reach their tool', () => {
  const t = feed(user('1', null, 'hi'), claude('2', '1', { type: 'thinking' }, text('Looking')),
    claude('3', '2', { type: 'tool_use', id: 'x', name: 'Bash', input: { command: 'ls\npwd' } }), user('4', '3', [{ type: 'tool_result', tool_use_id: 'x', content: 'a\nb' }]), claude('5', '4', text('Done')))
  assert.deepEqual(t.turns.map((x) => x.role), ['user', 'claude'])
  assert.deepEqual(t.turns[1]!.blocks[1], { t: 'tool', name: 'Bash', arg: 'ls', result: '2 lines', output: 'a\nb' })
  assert.equal(t.turns[1]!.blocks.length, 3)
  assert.equal(t.prompts, 1)
})
test('a rewind removes the abandoned branch, through lines that are not shown', () => {
  const t = feed(user('1', null, 'a'), claude('2', '1', text('A')), { type: 'link', uuid: 'l', parentUuid: '2' }, user('3', 'l', 'wrong'), claude('4', '3', text('W')), user('5', 'l', 'right'))
  assert.deepEqual(t.turns.map((x) => x.blocks[0]).map((b) => b?.t === 'p' && b.text), ['a', 'A', 'right'])
})
test('parallel tool results do not look like a rewind', () => {
  const t = feed(user('1', null, 'a'), claude('2', '1', { type: 'tool_use', id: 'x', name: 'Read', input: { file_path: 'C:\\dev\\app\\a.ts' } }), claude('3', '2', { type: 'tool_use', id: 'y', name: 'Read', input: { file_path: 'b' } }),
    user('4', '2', [{ type: 'tool_result', tool_use_id: 'x', content: '1' }]), user('5', '3', [{ type: 'tool_result', tool_use_id: 'y', content: '2', is_error: true }]), claude('6', '4', text('ok')), user('7', '6', 'next'))
  assert.equal(t.turns.length, 3)
  assert.equal(t.turns[1]!.blocks[0]!.t === 'tool' && t.turns[1]!.blocks[0]!.arg, 'a.ts')
  assert.equal(t.turns[1]!.blocks[1]!.t === 'tool' && t.turns[1]!.blocks[1]!.result, 'Failed')
})
test('unknown content is shown, unknown lines are ignored', () => {
  const t = feed({ type: 'brand-new-row', x: 1 }, user('1', null, 'a'), claude('2', '1', { type: 'hologram', data: 7 }))
  const b = t.turns[1]!.blocks[0]!
  assert.ok(b.t === 'unknown' && b.kind === 'hologram' && b.text.includes('7'))
  assert.equal(t.unreadable, false)
})
test('a changed format is reported as unreadable', () => {
  assert.equal(feed(...Array.from({ length: 8 }, (_, i) => ({ type: 'assistant', uuid: `${i}`, body: 'moved' }))).unreadable, true)
  const t = new Transcript('x'); t.feed([], 9); assert.equal(t.unreadable, true)
})
test('text added by Claude Code is not shown as yours', () => {
  assert.equal(readPrompt('<system-reminder>secret</system-reminder>'), null)
  assert.deepEqual(readPrompt('<command-message>x</command-message><command-name>/model</command-name>\n<command-args>opus</command-args>'), { text: '/model opus' })
  assert.deepEqual(readPrompt('<pasted_content id="a">\nhello\n</pasted_content>\nfix'), { text: `${mark('hello')}\nfix` })
  assert.deepEqual(readPrompt('<task-notification><summary>Build done</summary></task-notification>'), { note: 'Build done' })
  assert.equal(feed(user('1', null, 'meta', { isMeta: true }), user('2', null, 'from peer', { origin: { kind: 'peer' } })).prompts, 0)
})
test('messages queued mid-reply, questions and interrupts', () => {
  const t = feed(user('1', null, 'a'), claude('2', '1', { type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: {} }))
  assert.equal(t.question, 'AskUserQuestion')
  t.feed([user('3', '2', [{ type: 'tool_result', tool_use_id: 'q', content: 'yes' }]), { type: 'attachment', uuid: '4', parentUuid: '3', attachment: { type: 'queued_command', prompt: 'also this', commandMode: 'prompt', origin: { kind: 'human' } } }])
  assert.equal(t.question, ''); assert.equal(t.prompts, 2)
  t.feed([user('5', '4', [text('[Request interrupted by user]')])]); assert.equal(t.stopped, true)
})
test('diff keeps shared lines as context', () => {
  assert.deepEqual(diffLines('a\nb\nc', 'a\nx\ny\nc'), [[' ', 'a'], ['-', 'b'], ['+', 'x'], ['+', 'y'], [' ', 'c']])
  assert.deepEqual(diffLines('', 'n'), [['+', 'n']])
})
test('a prompt stopped before any reply can be taken back', () => {
  const t = feed(user('1', null, 'a'), claude('2', '1', text('A')), user('3', '2', 'oops'), claude('4', '3', { type: 'thinking' }))
  assert.equal(t.takeBack(), 'oops'); assert.equal(t.turns.length, 2); assert.equal(t.takeBack(), undefined)
})
test('a chosen name stays when Claude suggests another', () => {
  assert.equal(feed({ type: 'ai-title', aiTitle: 'A' }, { type: 'custom-title', customTitle: 'Mine' }, { type: 'ai-title', aiTitle: 'B' }).title, 'Mine')
})
test('Remote Control is on until its row is empty, and only claude.ai addresses count', () => {
  const t = new Transcript('x')
  t.feed([{ type: 'bridge-session', bridgeSessionId: 'cse_01Ab' }]); assert.equal(t.remote, 'https://claude.ai/code/session_01Ab')
  t.feed([{ type: 'bridge-session', bridgeSessionId: '' }]); assert.equal(t.remote, '')
  t.feed([{ type: 'system', subtype: 'bridge_status', url: 'https://example.com/code/session_1' }]); assert.equal(t.remote, '')
})
test('messages that wait are counted until they are passed on or taken back', () => {
  const t = new Transcript('x'), op = (operation: string, content?: string) => ({ type: 'queue-operation', operation, content })
  t.feed([op('enqueue', 'a'), op('enqueue', 'b'), op('enqueue', 'c'), op('dequeue'), op('remove', 'c'), op('enqueue', 'd')]); assert.deepEqual(t.queue, ['b', 'd'])
  t.feed([op('popAll', 'b'), op('popAll', 'd')]); assert.deepEqual([t.queue, t.back], [[], ['b', 'd']])
})
test('commands that Claude Code runs by itself show what they printed', () => {
  const t = new Transcript('x'), row = (content: string) => ({ type: 'system', subtype: 'local_command', content, uuid: content.slice(0, 40) })
  t.feed([row('<command-name>/rename</command-name>\n<command-args>lab</command-args>'), row('<local-command-stdout>Session renamed to: lab</local-command-stdout>'), row('<local-command-stdout> \x1b[1mContext usage\x1b[22m\ngrid</local-command-stdout>'),
    { type: 'user', isMeta: true, uuid: 'c', message: { content: '## Context Usage\n\n| a |' } }])
  assert.deepEqual(t.turns.map((x) => [x.role, x.blocks.map((b) => ('text' in b ? b.text.split('\n')[0] : ''))[0]]), [['user', '/rename lab'], ['note', 'Session renamed to: lab'], ['claude', '## Context Usage']])
})
test('remembers every place that the work went to', () => {
  const t = new Transcript('C:\\dev\\app'), use = (id: string, name: string, input: object) => ({ type: 'assistant', uuid: `u${id}`, cwd: 'C:\\dev\\app', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } })
  t.feed([
    use('1', 'Read', { file_path: 'C:\\dev\\hunt\\reports\\mail.md' }), use('2', 'Bash', { command: 'ls "D:/깃허브 OSS/x"' }),
    { type: 'user', uuid: 'r2', cwd: 'C:\\dev\\hunt', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: '2', content: 'D:\\out dir\\a.txt\nE:\\log.txt:3: hi' }] } },
    use('3', 'Read', { file_path: 'C:\\dev\\hunt\\reports\\mail.md' }),
  ], 0)
  assert.deepEqual([...t.places], ['D:/깃허브 OSS/x', 'C:\\dev\\hunt', 'D:\\out dir\\a.txt', 'E:\\log.txt', 'C:\\dev\\hunt\\reports\\mail.md'])
  assert.equal(t.files.size, 0)
})
test('files that Claude sends are shown, and so are pictures that a tool gave back', () => {
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }
  const t = feed(user('1', null, 'a'), claude('2', '1', { type: 'tool_use', id: 'x', name: 'SendUserFile', input: { files: ['C:\\out\\a.png'], caption: 'The chart' } }), user('3', '2', [{ type: 'tool_result', tool_use_id: 'x', content: 'Sent' }]),
    claude('4', '3', { type: 'tool_use', id: 'y', name: 'Read', input: { file_path: 'C:\\dev\\app\\b.png' } }), user('5', '4', [{ type: 'tool_result', tool_use_id: 'y', content: [text('One picture'), image] }]))
  assert.deepEqual(t.turns[1]!.blocks, [{ t: 'sent', files: ['C:\\out\\a.png'], text: 'The chart' }, { t: 'tool', name: 'Read', arg: 'b.png', result: 'Done', output: 'One picture', images: ['data:image/png;base64,AAAA'] }])
})
test('only the newest pictures from tools are kept', () => {
  const t = feed(user('u', null, 'a'))
  for (let i = 0; i < 25; i++) t.feed([claude(`c${i}`, i ? `r${i - 1}` : 'u', { type: 'tool_use', id: `t${i}`, name: 'Read', input: { file_path: 'a.png' } }), user(`r${i}`, `c${i}`, [{ type: 'tool_result', tool_use_id: `t${i}`, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: `${i}` } }] }])])
  const kept = t.turns.flatMap((x) => x.blocks).map((b) => b.t === 'tool' && !!b.images)
  assert.deepEqual([kept.length, kept.indexOf(true), kept.filter(Boolean).length], [26, 6, 20])
})
