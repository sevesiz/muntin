// Runs the built program as the host of a session, with a stand-in for Claude Code. This checks what a window relies on:
// a terminal, hooks, answers to requests, and an end that leaves nothing behind. Usage: node host.mjs <path to mtn>
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, existsSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const exe = process.argv[2], dir = realpathSync(mkdtempSync(join(tmpdir(), 'muntin host '))), wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const ok = (what, yes) => { console.log(yes ? 'ok  ' : 'FAIL', what); if (!yes) failed++ }
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (f()) return true; return false }

// The stand-in reports its start and asks for permission through the hooks it is given, then repeats what is typed.
for (const d of ['bin', 'work', 'config']) mkdirSync(join(dir, d))
writeFileSync(join(dir, 'bin/claude'), `#!${process.execPath}
import('node:child_process').then(({ spawn, spawnSync }) => {
  const s = JSON.parse(process.argv[process.argv.indexOf('--settings') + 1])
  const hook = (event, extra) => { const h = s.hooks[event][0].hooks[0]; return spawnSync(h.command, h.args, { input: JSON.stringify({ hook_event_name: event, session_id: 's', ...extra }), encoding: 'utf8' }) }
  hook('SessionStart')
  spawn('/bin/sh', ['-c', 'trap "" TERM; tail -f /dev/null & tail -f /dev/null; true'], { detached: true, stdio: 'ignore' })
  process.stdin.setRawMode(true)
  process.stdout.write('READY ' + process.stdout.columns + 'x' + process.stdout.rows + ' ' + process.cwd() + '\\r\\n')
  process.stdin.on('data', (d) => { process.stdout.write('GOT ' + d + '\\r\\n'); if (/ask/.test(d)) process.stdout.write('ANSWER ' + hook('PermissionRequest', { tool_name: 'Bash' }).stdout + '\\r\\n') })
})
`)
chmodSync(join(dir, 'bin/claude'), 0o755)

const file = join(dir, 'host.json')
const host = spawn(exe, ['--host', file, String(process.pid)], { stdio: 'inherit', env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: join(dir, 'config') } })
let ended = false
host.on('exit', () => (ended = true))
ok('starts and says where it is', await until(() => existsSync(file)))
const about = JSON.parse(readFileSync(file, 'utf8')), link = connect(about.port, '127.0.0.1'), said = [], tab = randomUUID()
let text = '', rest = Buffer.alloc(0)
link.on('data', (d) => {
  rest = Buffer.concat([rest, d])
  while (rest.length >= 5 && rest.length >= 5 + rest.readUInt32LE(0)) {
    const n = rest.readUInt32LE(0), body = rest.subarray(5, 5 + n)
    if (rest[4]) text += body.subarray(36); else said.push(JSON.parse(body))
    rest = rest.subarray(5 + n)
  }
})
const send = (kind, body) => { const head = Buffer.alloc(5); head.writeUInt32LE(body.length); head[4] = kind; link.write(Buffer.concat([head, body])) }
const tell = (v) => send(0, Buffer.from(JSON.stringify(v))), type = (t) => send(1, Buffer.from(tab + t))
link.write(JSON.stringify({ window: about.key }) + '\n')
ok('lets the window in', await until(() => said.some((m) => m.on === 'hello')))
tell({ do: 'open', id: 1, tab, start: { cwd: join(dir, 'work'), sessionId: randomUUID(), options: {} }, cols: 100, rows: 30 })
ok('starts a session', await until(() => said.some((m) => m.re === 1 && m.ok > 0)))
ok('in a terminal of the right size and folder', await until(() => text.includes(`READY 100x30 ${join(dir, 'work')}`)))
ok('hears its hooks', said.some((m) => m.on === 'hook' && m.event.hook_event_name === 'SessionStart'))
type('안녕 ask')
ok('types, also Korean', await until(() => text.includes('GOT 안녕 ask')))
ok('passes a request on', await until(() => said.some((m) => m.request)))
tell({ do: 'answer', id: 2, request: said.find((m) => m.request)?.request, answer: { yes: 'done' } })
ok('and the answer back', await until(() => text.includes('ANSWER {"yes":"done"}')))
const pid = said.find((m) => m.re === 1)?.ok
const table = () => execFileSync('ps', ['-axo', 'pid=,ppid=,stat=,command='], { encoding: 'utf8' }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l)).filter((m) => m && !m[3].startsWith('Z')).map((m) => ({ pid: +m[1], up: +m[2], what: m[4] }))
const all = table(), family = [pid]
for (const p of family) family.push(...all.filter((x) => x.up === p).map((x) => x.pid))
ok('which runs a command of its own', family.length >= 4)
tell({ do: 'close', tab })
ok('ends when asked', await until(() => said.some((m) => m.on === 'tab-exit')))
ok('with everything it started', await until(() => !table().some((x) => family.includes(x.pid))))
link.end()
ok('and the host ends last', await until(() => ended, 6000))
if (!ended) host.kill()
if (failed) console.log({ text, said, family, left: table().filter((x) => family.includes(x.pid)) })
process.exit(failed ? 1 : 0)
