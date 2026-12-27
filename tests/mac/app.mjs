// Opens the installed app the way the Finder does, and has a conversation through the real Claude Code. Its answers come from
// a stand-in on this computer, so no account is needed. Only for a computer that is thrown away afterwards: it writes to the
// home folder and moves the pointer. Usage: node app.mjs <folder for screenshots>
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'

if (!process.env.CI) { console.log('This changes the home folder, so it only runs in CI.'); process.exit(1) }
const out = process.argv[2], home = homedir(), work = join(home, 'my project'), wait = (ms) => new Promise((r) => setTimeout(r, ms))
for (const d of [out, work, join(home, '.claude')]) mkdirSync(d, { recursive: true })
let failed = 0
const ok = (what, yes) => { console.log(yes ? 'ok  ' : 'FAIL', what); if (!yes) failed++ }
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(300)) if (f()) return true; return false }

const words = (c) => (typeof c === 'string' ? c : (c ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'))
const server = createServer((q, r) => {
  let body = ''
  q.on('data', (d) => (body += d)).on('end', () => {
    if (!q.url.includes('/messages') || q.url.includes('count_tokens')) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{"input_tokens":10}') }
    const m = JSON.parse(body), last = m.messages.filter((x) => x.role === 'user').at(-1), done = Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_result')
    const said = words(last.content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim(), run = !done && m.tools?.length && /^RUN (.*)/m.exec(said)
    const block = run ? { type: 'tool_use', id: `toolu_${Date.now()}`, name: 'Bash', input: { command: run[1], description: 'Run it' } } : { type: 'text', text: m.tools?.length ? (done ? 'It ran.' : `You said: ${said.slice(-80)}`) : '{"title":"First try"}' }
    const usage = { input_tokens: 10, output_tokens: 5 }, stop_reason = run ? 'tool_use' : 'end_turn', message = { id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model: m.model, content: [], stop_reason: null, stop_sequence: null, usage }
    if (!m.stream) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ ...message, content: [block], stop_reason })) }
    const send = (type, d) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`)
    r.writeHead(200, { 'content-type': 'text/event-stream' })
    send('message_start', { message })
    send('content_block_start', { index: 0, content_block: run ? { ...block, input: {} } : { type: 'text', text: '' } })
    send('content_block_delta', { index: 0, delta: run ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } })
    send('content_block_stop', { index: 0 }); send('message_delta', { delta: { stop_reason, stop_sequence: null }, usage }); send('message_stop', {}); r.end()
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
writeFileSync(join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', numStartups: 9, projects: { [work]: { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true } } }))
writeFileSync(join(home, '.claude/settings.json'), JSON.stringify({ env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, ANTHROPIC_AUTH_TOKEN: 'local-test', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } }))

const script = (s) => { try { return execFileSync('osascript', ['-e', s], { encoding: 'utf8' }).trim() } catch (e) { console.log('osascript:', String(e.stderr).trim()); return '' } }
const events = (s) => script(`tell application "System Events" to ${s}`), type = (t) => events(`keystroke "${t}"`), enter = () => events('key code 36')
const click = (x, y) => execFileSync('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics'); for (const t of [5, 1, 2]) { $.CGEventPost(0, $.CGEventCreateMouseEvent(null, t, { x: ${x}, y: ${y} }, 0)); delay(0.1) }`])
let n = 0
const look = (name) => execFileSync('screencapture', ['-x', join(out, `${++n}-${name}.png`)])
const running = (name) => { try { return execFileSync('pgrep', ['-fl', name], { encoding: 'utf8' }).trim() } catch { return '' } }
const said = () => { const d = join(home, '.claude/projects', work.replace(/[^A-Za-z0-9]/g, '-')); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.jsonl')).map((f) => readFileSync(join(d, f), 'utf8')).join('') : '' }

// `open` gives it only what the Finder would: no PATH from a shell.
spawn('/usr/bin/open', ['/Applications/Muntin.app', '--args', work], { env: { HOME: home, PATH: '/usr/bin:/bin' }, stdio: 'inherit' })
ok('opens', await until(() => running('MacOS/mtn'), 15000))
await wait(8000); look('start')
click(768, 370); await wait(1500); look('new session')
type('hello from a Mac'); await wait(500); look('typed'); enter()
ok('Claude Code is found and answers', await until(() => said().includes('You said: hello from a Mac'), 40000))
ok('in a host of its own', running('muntin-host').includes('--host'))
await wait(2500); look('answer')
type('RUN touch made-here.txt'); enter(); await wait(9000); look('asks')
const host = running('muntin-host')
// Command Q closes the window. The session goes on without it.
events('keystroke "q" using command down')
ok('quits with Command Q', await until(() => !running('MacOS/mtn'), 8000))
ok('and its session goes on', !!host && running('muntin-host').includes('--host'))
spawn('/usr/bin/open', ['/Applications/Muntin.app', '--args', work], { env: { HOME: home, PATH: '/usr/bin:/bin' } })
await wait(9000); look('again')
// A window of Muntin's own for a command. It asks a second Claude Code for what it shows.
click(768, 370); await wait(500); type('/context'); await wait(700); enter(); await wait(8000); look('context')
if (failed) console.log(said().slice(-3000), running('claude'))
server.close()
process.exit(failed ? 1 : 0)
