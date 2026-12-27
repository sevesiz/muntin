import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changeBlocks, commandOf, filesOf, formContent, formQuestions, mcpError, modeOf, patchLines, reason, textInput, toTurns } from '../src/lib/codexItems.ts'
import { mark } from '../src/lib/pastes.ts'

const F = 'C:\\work\\app'
const user = (id: string, text: string) => ({ type: 'userMessage', id, content: [{ type: 'text', text }] })
const say = (id: string, text: string) => ({ type: 'agentMessage', id, text })

test('a turn becomes a question and what came of it', () => {
  const t = toTurns({ id: 't', status: 'completed', startedAt: 10, completedAt: 12, items: [user('u', 'Fix it'), { type: 'reasoning', id: 'r', summary: ['hm'] },
    { type: 'commandExecution', id: 'c', command: 'powershell -Command "npm test"', commandActions: [{ type: 'unknown', command: 'npm test' }], status: 'completed', exitCode: 0, aggregatedOutput: 'a\nb\n' }, say('m', 'Done.')] }, F)
  assert.deepEqual(t.map((x) => [x.role, x.at]), [['user', 10_000], ['claude', 10_000]])
  assert.deepEqual(t[1]!.blocks, [{ t: 'tool', name: 'Command', arg: 'npm test', result: '2 lines', output: 'a\nb' }, { t: 'p', text: 'Done.' }])
})
test('a message added during the work starts a new question', () => {
  const t = toTurns({ id: 't', status: 'interrupted', items: [user('u', 'One'), say('m', 'Working'), user('v', 'Two'), say('n', 'Sure')] }, F)
  assert.deepEqual(t.map((x) => x.role), ['user', 'claude', 'user', 'claude', 'note'])
  assert.equal(new Set(t.map((x) => x.id)).size, 5)
})
test('changes are shown as lines, and only those that were made count', () => {
  assert.deepEqual(patchLines('update', '@@ -1,2 +1,2 @@\n same\n-old\n+new\n\\ No newline at end of file\n'), [[' ', 'same'], ['-', 'old'], ['+', 'new']])
  assert.deepEqual(patchLines('add', '-- a list\n'), [['+', '-- a list']])
  const change = (status: string) => ({ type: 'fileChange', id: status, status, changes: [{ path: `${F}\\src\\${status}.ts`, kind: { type: 'add' }, diff: 'x\n' }] })
  assert.deepEqual(changeBlocks(change('declined'), F), [{ t: 'diff', file: 'src/declined.ts', lines: [['+', 'x']], failed: 'Not allowed' }])
  assert.deepEqual(filesOf([{ id: 't', status: 'completed', items: [change('declined'), change('completed')] }], F), ['src/completed.ts'])
})
test('content that Muntin does not know is shown, not dropped', () => {
  assert.equal(toTurns({ id: 't', status: 'completed', items: [user('u', 'x'), { type: 'brandNew', id: 'b' }] }, F)[1]!.blocks[0]!.t, 'unknown')
})
test('errors and access read as words', () => {
  assert.equal(reason({ message: '{"error":{"message":"No such model"}}' }), 'No such model')
  assert.match(reason({ message: "The 'a' model is not supported when using Codex with a ChatGPT account." }), /Settings > Codex/)
  assert.match(reason({ message: 'x', codexErrorInfo: 'unauthorized' }), /sign in again/)
  assert.equal(modeOf('never', { type: 'dangerFullAccess' }), 'full-access')
  assert.equal(modeOf('untrusted', { type: 'readOnly' }), 'custom')
  assert.equal(commandOf({ command: 'x' }), 'x')
})
test('Codex keeps which part was pasted, also with letters of several bytes', () => {
  const long = Array.from({ length: 30 }, (_, i) => `줄 ${i}`).join('\n'), sent = textInput(`한글 ${mark(long)} 끝`)
  assert.equal(sent.text, `한글 ${long} 끝`)
  const t = toTurns({ id: 't', status: 'completed', items: [{ type: 'userMessage', id: 'u', content: [sent] }] }, F)
  assert.deepEqual(t[0]!.blocks, [{ t: 'p', text: '한글' }, { t: 'p', text: long, pasted: true }, { t: 'p', text: '끝' }])
})
test('a command of the user shows what it printed', () => {
  const t = toTurns({ id: 't', status: 'completed', items: [{ type: 'commandExecution', id: 'c', source: 'userShell', command: 'x', commandActions: [{ command: 'git status' }], aggregatedOutput: 'clean\r\n', status: 'completed', exitCode: 0 }] }, F)
  assert.deepEqual(t.map((x) => [x.role, x.blocks[0]]), [['user', { t: 'p', text: '! git status' }], ['note', { t: 'p', text: 'clean' }]])
})

test('an MCP server’s form becomes questions, and the answers go back in its own terms', () => {
  const schema = { required: ['place', 'count'], properties: {
    place: { type: 'string', title: 'Place', oneOf: [{ const: 'n', title: 'North, or up' }, { const: 's', title: 'South' }] }, count: { type: 'integer' }, quick: { type: 'boolean', title: 'Quick', default: true },
    tags: { type: 'array', title: 'Tags', items: { type: 'string', enum: ['a', 'b, c'] } }, old: { type: 'string', enum: ['x'], enumNames: ['Ex'] }, note: { type: 'string', title: 'Place' } } }
  const q = formQuestions(schema)!
  assert.deepEqual(q.map((x) => [x.question, x.options.map((o) => o.label), !!x.closed, !!x.optional]), [
    ['Place', ['North, or up', 'South'], true, false], ['count', [], false, false], ['Quick', ['Yes', 'No'], true, true], ['Tags', ['a', 'b, c'], true, true], ['old', ['Ex'], true, true], ['Place (note)', [], false, true]])
  assert.deepEqual([q[1]!.number, q[2]!.hint, q[3]!.multiSelect], ['whole', 'Usually Yes', true])
  assert.deepEqual(formContent(schema, { Place: 'North, or up', count: ' 3 ', Quick: 'No', Tags: 'a, b, c', old: 'Ex', 'Place (note)': '' }), { place: 'n', count: 3, quick: false, tags: ['a', 'b, c'], old: 'x' })
  assert.throws(() => formContent(schema, { count: '3.5' }), (e) => /whole number/.test(String(e)))
  assert.equal(formQuestions({ properties: { deep: { type: 'object' } } }), null)
  assert.deepEqual(formQuestions({ properties: {} }), [])
})
test('an MCP server’s failure is told without type names', () => {
  assert.equal(mcpError('MCP startup failed: program not found'), 'program not found')
  assert.equal(mcpError('MCP startup failed: handshaking with MCP server failed: Send message error Transport [a::B<c::D>] error: Client error: HTTP request failed: no route, when send initialize request'), 'HTTP request failed: no route')
})
test('a picture that Codex made is shown', () => {
  const blocks = toTurns({ id: 't', status: 'completed', items: [user('u', 'Draw'), { type: 'imageGeneration', id: 'i', status: 'completed', revisedPrompt: 'A cat', savedPath: 'C:\\out\\cat.png' }] }, F)[1]!.blocks
  assert.deepEqual(blocks, [{ t: 'sent', files: ['C:\\out\\cat.png'], text: 'A cat' }])
})
