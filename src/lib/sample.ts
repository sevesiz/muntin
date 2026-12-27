import type { Limit } from './limits'
import type { Session } from './types'

const ago = (min: number) => Date.now() - min * 60_000
export const sample = (): Session[] => [
  {
    id: 'auth', context: 46, awake: true, mb: 284, files: ['src/auth/refresh.ts'], title: 'Fix token refresh race', folder: '~/dev/atlas-api', when: 'now', status: 'waiting',
    turns: [
      { id: 'a01', role: 'user', at: ago(96), blocks: [{ t: 'p', text: 'How does sign-in work in this project?' }] },
      { id: 'a02', role: 'claude', at: ago(96), end: ago(95), blocks: [
        { t: 'tool', name: 'Read', arg: 'src/auth/session.ts', result: '131 lines' }, { t: 'tool', name: 'Read', arg: 'src/http/client.ts', result: '88 lines' },
        { t: 'p', text: 'A short access token goes with every request, and a refresh token replaces it when it expires.' } ] },
      { id: 'a03', role: 'user', at: ago(71), blocks: [{ t: 'p', text: 'Add a log line whenever a token is refreshed.' }] },
      { id: 'a04', role: 'claude', at: ago(71), end: ago(69), blocks: [
        { t: 'diff', file: 'src/auth/session.ts', lines: [[' ', '  await store.save(token)'], ['+', "  log.info('token refreshed', { session: id })"]] }, { t: 'tool', name: 'Bash', arg: 'npm run lint', result: 'Done' },
        { t: 'p', text: 'Every refresh is logged now, with the session but without the token.' } ] },
      { id: 'a05', role: 'note', compact: true, blocks: [] },
      { id: 'a1', role: 'user', at: ago(9), blocks: [{ t: 'p', text: 'Users get logged out when two requests hit an expired token at the same time. Find out why and fix it.' }] },
      { id: 'a2', role: 'claude', at: ago(9), end: ago(4), blocks: [
        { t: 'tool', name: 'Search', arg: 'refreshToken', result: '6 matches in 3 files', output: 'src/auth/refresh.ts\nsrc/auth/session.ts\nsrc/http/client.ts' },
        { t: 'tool', name: 'Read', arg: 'src/auth/refresh.ts', result: '48 lines' },
        { t: 'p', text: 'Both requests call `refresh()` with the same refresh token. The server rotates it on first use, so the second call sends a token that is already spent. That returns a 401, and the client signs the user out.' },
        { t: 'p', text: 'I made concurrent callers wait for a single refresh:' },
        { t: 'diff', file: 'src/auth/refresh.ts', lines: [
          ['+', 'let inflight: Promise<Token> | null = null'], [' ', ''],
          [' ', 'export async function refresh(session: Session) {'],
          ['-', '  const next = await requestToken(session.refreshToken)'],
          ['+', '  inflight ??= requestToken(session.refreshToken)'],
          ['+', '    .finally(() => { inflight = null })'],
          ['+', '  const next = await inflight'],
          [' ', '  return save(session, next)'], [' ', '}'] ] },
        { t: 'table', head: ['Case', 'Before', 'After'], rows: [
          ['One request', '1 refresh', '1 refresh'], ['Two at once', '2 refreshes, 401', '1 refresh'], ['Refresh fails', 'Signed out', 'Signed out'] ] },
        { t: 'p', text: '**Concurrent requests now share one refresh**, and the lock clears whether it succeeds or fails.' } ] },
      { id: 'a3', role: 'user', at: ago(1), blocks: [{ t: 'p', text: 'Run the auth tests.' }] },
      { id: 'a4', role: 'claude', at: ago(1), end: ago(1), blocks: [
        { t: 'p', text: 'I need your approval to run the test suite.' },
        { t: 'ask', command: 'npm test -- src/auth', reason: 'Runs the auth tests in ~/dev/atlas-api' } ] } ],
  },
  {
    id: 'check', context: 12, awake: true, mb: 238, files: [], title: 'Verify: shared refresh', folder: '~/dev/atlas-api', when: '2 min', status: 'idle', source: 'auth',
    turns: [
      { id: 'c1', role: 'user', blocks: [
        { t: 'p', text: 'Try to disprove this before you agree with it:' },
        { t: 'p', text: 'Concurrent requests now share one refresh, and the lock clears whether it succeeds or fails.' } ] },
      { id: 'c2', role: 'claude', blocks: [
        { t: 'tool', name: 'Read', arg: 'src/auth/refresh.ts', result: '52 lines' },
        { t: 'p', text: '**Partly true, with a serious bug.** The lock does clear, but `inflight` is shared by the whole process, not by one session.' },
        { t: 'p', text: 'If two different users refresh at once, the second user receives the first user’s token. Keep one pending refresh per session instead:' },
        { t: 'code', lang: 'ts', text: 'const inflight = new Map<string, Promise<Token>>()' } ] } ],
  },
  {
    id: 'docs', remote: 'https://claude.ai/code/session_sample', context: 31, awake: true, mb: 262, files: ['docs/install.md'], title: 'Rewrite the install guide', folder: '~/dev/handbook', when: '12 min', status: 'running',
    turns: [
      { id: 'd1', role: 'user', blocks: [{ t: 'p', text: 'The Windows install steps are out of date. Rewrite them and keep it short.' }] },
      { id: 'd2', role: 'claude', blocks: [
        { t: 'tool', name: 'Read', arg: 'docs/install.md', result: '112 lines' },
        { t: 'p', text: 'Three steps are no longer needed:' },
        { t: 'list', items: ['Installing Node separately', 'Editing `PATH` by hand', 'Restarting after setup'] },
        { t: 'tool', name: 'Edit', arg: 'docs/install.md', result: '+18 −61' },
        { t: 'p', text: 'I’m checking the remaining links now.' } ] } ],
  },
  { id: 'csv', context: 58, awake: false, mb: 0, files: ['src/import/parse.ts'], title: 'Speed up CSV import', folder: '~/dev/ledger', when: 'Yesterday', status: 'idle', turns: [
    { id: 'e1', role: 'user', blocks: [{ t: 'p', text: 'Importing a large CSV freezes the window. Where is the time going?' }] },
    { id: 'e2', role: 'claude', blocks: [{ t: 'p', text: 'Parsing runs on the main thread. Moving `parseRows()` to a worker keeps the window responsive.' }] } ] },
  { id: 'icons', context: 9, awake: false, mb: 0, files: ['assets/tray.ico'], title: 'Replace the tray icon', folder: '~/dev/ledger', when: 'Sunday', status: 'idle', turns: [
    { id: 'f1', role: 'user', blocks: [{ t: 'p', text: 'The tray icon is blurry at 150% scaling.' }] },
    { id: 'f2', role: 'claude', blocks: [{ t: 'p', text: 'Only a 16 px icon is bundled. I added 24, 32 and 48 px versions. The drawing is in `docs/tray.svg`.' }, { t: 'sent', files: ['docs/tray.svg'], text: 'The new icon' }] } ] },
  { id: 'ci', context: 22, awake: true, mb: 251, files: ['.github/workflows/ci.yml', 'src/http/client.ts'], title: 'Cache dependencies in CI', folder: '~/dev/atlas-api', when: 'Dec 18', status: 'idle', turns: [
    { id: 'g1', role: 'user', blocks: [{ t: 'p', text: 'CI reinstalls everything on each run.' }] },
    { id: 'g2', role: 'claude', blocks: [{ t: 'p', text: 'The cache key included the commit hash, so it never matched. It now uses the lockfile hash.' }] } ] },
  { id: 'retry', context: 37, awake: true, mb: 273, files: ['src/http/client.ts', 'src/http/backoff.ts'], title: 'Add request retries', folder: '~/dev/atlas-api', when: '4 min', status: 'running', turns: [
    { id: 'h1', role: 'user', blocks: [{ t: 'p', text: 'Retry failed GET requests with backoff.' }] },
    { id: 'h2', role: 'claude', blocks: [{ t: 'tool', name: 'Edit', arg: 'src/http/client.ts', result: '+24 −3' }, { t: 'p', text: 'Retries work for GET. I’m adding a cap so a slow server isn’t flooded.' }, { t: 'tool', name: 'Edit', arg: 'src/http/backoff.ts', result: '+9 −2' }, { t: 'tool', name: 'Bash', arg: 'npm run typecheck', result: 'Running' }] } ] },
  { id: 'search', context: 64, awake: false, mb: 0, files: [], title: 'Compare search libraries', folder: '~/dev/handbook', when: 'Dec 17', status: 'idle', turns: [
    { id: 'i1', role: 'user', blocks: [{ t: 'p', text: 'Which client-side search library fits a 400-page site?' }] },
    { id: 'i2', role: 'claude', blocks: [{ t: 'p', text: 'Use one that loads its index in pieces. A single index for 400 pages makes the first search slow.' }] } ] },
]

/** Agents that the “Add request retries” session started. */
export const sampleAgents = (): Session[] => [
  { id: 'agent-1', parent: 'retry', kind: 'Explore', model: 'claude-haiku-5-5', recent: true, context: 0, awake: true, mb: 0, files: [], title: 'Find every caller of get()', folder: '~/dev/atlas-api', when: 'now', status: 'running', turns: [
    { id: 'j1', role: 'user', blocks: [{ t: 'p', text: 'List every place that calls get() and say whether it can be retried safely.' }] },
    { id: 'j2', role: 'claude', blocks: [{ t: 'p', text: '14 callers so far. I’m checking which ones change data.' }, { t: 'tool', name: 'Grep', arg: 'client\\.get\\(', result: '14 lines' }, { t: 'tool', name: 'Read', arg: 'src/orders/list.ts', result: 'Running' }] }] },
  { id: 'agent-2', parent: 'retry', kind: 'general-purpose', model: 'claude-opus-5-6', recent: true, context: 0, awake: true, mb: 0, files: [], title: 'Write backoff tests', folder: '~/dev/atlas-api', when: 'now', status: 'running', turns: [
    { id: 'k1', role: 'user', blocks: [{ t: 'p', text: 'Write tests for src/http/backoff.ts.' }] },
    { id: 'k2', role: 'claude', blocks: [{ t: 'p', text: 'Next I’ll test that the delay never passes the cap.' }, { t: 'tool', name: 'Write', arg: 'src/http/backoff.test.ts', result: '61 lines' }, { t: 'tool', name: 'Bash', arg: 'npm test -- backoff', result: 'Running' }] }] },
]

export const sampleLimits = (): Limit[] => [
  { key: 'claude 300', agent: 'claude', name: '5-hour limit', used: 62, reset: Date.now() + 128 * 60_000, length: 300 * 60_000, at: Date.now(), past: [[ago(170), 4], [ago(110), 22], [ago(61), 41], [ago(20), 55], [ago(2), 62]], told: 0 },
  { key: 'claude 10080', agent: 'claude', name: 'Weekly limit', used: 41, reset: Date.now() + 3.4 * 86_400_000, length: 7 * 86_400_000, at: Date.now(), past: [[ago(3000), 18], [ago(1500), 30], [ago(2), 41]], told: 0 },
]
