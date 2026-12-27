import assert from 'node:assert/strict'
import { test } from 'node:test'
import { find, hooks, models, need, plugins, rules, servers, short, skills, status, viewOf } from '../src/lib/claude.ts'

test('a command alone has a window, and one with words does its work', () => {
  assert.deepEqual([viewOf('/mcp'), viewOf('/effort '), viewOf('/allowed-tools'), viewOf('/model opus'), viewOf('/context'), viewOf('constructor')], ['mcp', 'model', 'rules', undefined, undefined, undefined])
})
test('a question that Claude Code doesn’t know has a reason in words', () => {
  assert.deepEqual(need({ ok: { a: 1 } }), { a: 1 })
  assert.throws(() => need({ error: 'Unsupported control request subtype: x' }), (e) => /Update it/.test(String(e)))
  assert.throws(() => need({ error: 'No conversation found' }), (e) => e === 'No conversation found')
  assert.throws(() => need(undefined), (e) => /Update it/.test(String(e)))
})
test('models', () => {
  assert.deepEqual(models({ models: [{ value: 'default', displayName: 'Default', description: 'D', supportsEffort: true, supportedEffortLevels: ['low'] }, { value: 'x' }] }), [{ value: '', name: 'Default', does: 'D', efforts: ['low'] }, { value: 'x', name: 'x', does: '', efforts: [] }])
  assert.deepEqual(models({}), [])
})
test('servers, with those that wait for a yes', () => {
  const got = servers({ mcpServers: [
    { name: 'lab', status: 'connected', scope: 'project', source: 'project', config: { command: 'node', args: ['a.mjs'] }, tools: [{ name: 'ping' }] },
    { name: 'web', status: 'failed', error: 'ECONNREFUSED', scope: 'user', config: { url: 'http://x' } }, { name: 'new', status: 'later' }] }, ['lab', 'other'])
  assert.deepEqual(got.map((s) => [s.name, s.state, s.error, s.from, s.at, s.tools.length, s.web]), [
    ['lab', 'Connected', '', 'Shared with the project', 'node a.mjs', 1, false], ['web', 'Failed', 'ECONNREFUSED', 'All your folders', 'http://x', 0, true], ['new', 'Connecting', '', '', '', 0, false], ['other', 'Waiting for your approval', '', 'Shared with the project', '', 0, false]])
})
test('skills, with those that are off', () => {
  const usage = { skills: { skillFrontmatter: [{ name: 'run', source: 'built-in', tokens: 9 }, { name: 'p:go', source: 'plugin', pluginName: 'p', tokens: 1 }, { name: 'mine', source: 'userSettings', tokens: 2 }, { name: 'here', source: 'projectSettings', tokens: 3 }] } }
  const got = skills(usage, { commands: [{ name: 'here', description: 'Local' }] }, [{ gone: 'off', mine: 'off' }, { mine: 'on', quiet: 'user-invocable-only' }])
  assert.deepEqual(got.map((s) => [s.name, s.from, s.on, s.fixed]), [['here', 'This folder', true, false], ['mine', 'Yours', true, false], ['quiet', 'Only when you ask', true, false], ['p:go', 'p', true, true], ['run', 'Built in', true, false], ['gone', 'Off', false, false]])
  assert.deepEqual(got[0]!.does, 'Local')
})
test('rules can be removed only from files that Muntin may change', () => {
  const rule = (source: string, editability: string, behavior = 'allow') => ({ behavior, source, rule: 'Bash(ls)', editability })
  assert.deepEqual(rules({ state: { rules: [rule('localSettings', 'persistent'), rule('policySettings', 'persistent', 'deny'), rule('cliArg', 'session', 'ask'), rule('userSettings', 'x', 'odd')] } }).map((r) => [r.list, r.from, r.place]), [['allow', 'This folder, only you', 'folder'], ['deny', 'Your organization', undefined], ['ask', 'Claude Code', undefined]])
})
test('the status is about the session, not about the process that answered', () => {
  const r = { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2' }, { label: 'Session ID', value: 'other' }, { label: 'Kind', key: 'session_kind', value: 'x' }, { label: 'Model', value: 'a' }] }, { title: 'Empty', rows: [{ label: 'MCP servers', value: '0' }] }] }
  assert.deepEqual(status(r, { id: 'mine', model: 'Opus' }), [{ title: 'Session', rows: [['Version', '2'], ['Session ID', 'mine'], ['Model', 'Opus']] }])
})
test('short numbers', () => {
  assert.deepEqual([950, 1000, 18053, 99_960, 948_947, 999_600, 1_000_000].map(short), ['950', '1k', '18.1k', '100k', '949k', '1M', '1M'])
})
test('hooks stand under their event', () => {
  assert.deepEqual(hooks({ events: [{ name: 'Stop', summary: 'S' }], hooks: [{ event: 'Stop', matcher: '', commandText: 'x', sourceLabel: 'User' }, { event: 'Other' }] }), [{ event: 'Stop', about: 'S', hooks: [{ matcher: '', does: 'x', from: 'User' }] }])
})
test('plugins and what can be added', () => {
  assert.deepEqual(plugins([{ id: 'cc-x@builtin', displayName: 'X', summary: 'Y', enabled: true, version: 'unknown' }, { id: 'a@b', version: '1', scope: 'project', enabled: false }]).map((p) => [p.name, p.market, p.version, p.scope, p.on, p.builtin]), [['X', 'builtin', '', 'user', true, true], ['a', 'b', '1', 'project', false, false]])
  const o = (name: string, does = '') => ({ id: name, name, does, from: 'm' })
  assert.deepEqual(find([o('z', 'uses git'), o('my-git'), o('github'), o('git'), o('other')], 'git').map((x) => x.name), ['git', 'github', 'my-git', 'z'])
  assert.deepEqual(find([o('first-pass', 'all of it'), o('one', 'First of all')], 'first of all').map((x) => x.name), ['one', 'first-pass'])
  assert.deepEqual(find([o('a'), o('b')], '', 1).length, 1)
})
