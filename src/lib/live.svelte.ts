/** Connects the window to Claude Code through the Rust side. */
import { Channel, invoke } from '@tauri-apps/api/core'
import { Image as Picture } from '@tauri-apps/api/image'
import darkMark from '../../src-tauri/icons/mark-dark.svg?raw'
import lightMark from '../../src-tauri/icons/mark-light.svg?raw'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow, UserAttentionType } from '@tauri-apps/api/window'
import { ask, open } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { prefs, savePrefs, sessionChoices } from './settings.svelte'
import { unsaved } from './files.svelte'
import { limitName } from './limits'
import { loadLimits, named, reading } from './limits.svelte'
import { grid, SLOTS, validTree } from './layout'
import { about, store, type WorkTab } from './store.svelte'
import { mac, when } from './system'
import { asking, busyNow, glance, menuLines, printed, typed, createTerminal, dropTerminal, covered, output, stretch } from './terminals'
import { runTool } from './tools'
import { pointed, readMenu, standsFor, type Choices } from './menus'
import { keystrokes, marked, plain, saidIn } from './pastes'
import { addedToCodex, read as readCodex, blankCodex, codex, connectCodex, perSession, verifyCodex, working } from './codex.svelte'
import { later } from './activity'
import { moved } from './manager'
import { connectPhone } from './phone.svelte'
import { answered, askText, cloudTools, connectCloud, explain, goesAhead, goesUp, own, renameOwn, runCloudTool, sendOwn, show as showCloud, startOwn } from './cloud.svelte'
import { asked, connectManager, followManager, managerTools, runManagerTool } from './manager.svelte'
import type { Code } from './cloud'
import { clashes, edits, fileKey } from './clash'
import { arrived, type Await } from './sent'
import { backFromUpdate, connectSettings, connectUpdates, saveNow } from './desktop.svelte'
import { readPrompt, toolBlock, Transcript } from './transcript'
import type { Ask, Before, Block, Cell, Driver, Options, Session, VerifyDraft } from './types'

type Meta = { id: string; path: string; title: string; cwd: string; modified: number; size: number; used?: string; gone?: boolean }
type Hook = Record<string, any>
const FIRST = 1_500_000

/** Reading position in each transcript. */
const readers = new Map<string, { t: Transcript; end: number; tail: number }>()
const checks = new Map<string, VerifyDraft>()
const tabs = $state<Record<string, string>>({}) // session id -> tab
/** Terminals of sessions that ended before they started, kept so their last output can be read. */
const ended = $state<Record<string, string>>({})
export const tabOf = (id: string): string | undefined => tabs[id] ?? ended[id]

const sessionOf = (tab: string) => { const id = Object.keys(tabs).find((k) => tabs[k] === tab); return id ? store.get(id) : undefined }
/** Everything typed into one terminal goes out in the order it was typed. */
const lanes = new Map<string, Promise<unknown>>()
function put(tab: string, data: string): Promise<unknown> {
  const next = (lanes.get(tab) ?? Promise.resolve()).then(() => invoke('write_tab', { tab, data }))
  lanes.set(tab, next.catch(() => {}))
  return next
}
const fail = (id: string | undefined, e: unknown) => store.notify('failed', String(e instanceof Error ? e.message : e), id, true)

const blank = (id: string, folder: string, title: string): Session => ({ id, folder, title, when: 'now', modified: Date.now(), used: Date.now(), status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [], run: 'off', queued: [] })

// Reading

/** A name given while Claude Code was busy counts until its own record has it. */
function nameOr(id: string, title: string) {
  if (prefs.names[id] === title) { delete prefs.names[id]; savePrefs() }
  return prefs.names[id] ?? title
}
/** Hands such a name over once Claude Code can take a command. */
const naming = new Set<string>()
function handName(s: Session) {
  const name = prefs.names[s.id]
  if (!name || naming.has(s.id) || !free(s)) return
  naming.add(s.id)
  void deliver(s, `/rename ${name}`).catch(console.error)
  // Should it end up with another name, that one is right.
  setTimeout(() => { naming.delete(s.id); if (prefs.names[s.id] === name) { delete prefs.names[s.id]; savePrefs() } }, 15_000)
}

async function refreshList() {
  const seen = new Map(store.sessions.map((s) => [s.id, s]))
  for (const m of await invoke<Meta[]>('list_sessions')) {
    const s = seen.get(m.id)
    const used = Date.parse(m.used ?? '') || m.modified
    // Until its next message, a conversation still names the folder that was moved.
    const folder = m.gone ? moved(m.cwd, prefs.moved) : m.cwd, gone = m.gone && folder === m.cwd
    if (s && s.gone !== gone) Object.assign(s, { gone, folder })
    if (!s) store.sessions.push({ ...blank(m.id, folder, m.title), gone, path: m.path, modified: m.modified, used, when: when(used) })
    else { s.path = m.path; s.modified = m.modified; s.used = used; s.when = when(used); s.fresh = false; if (!s.source) s.title = nameOr(s.id, m.title) }
  }
  store.sessions.sort((a, b) => (b.used ?? 0) - (a.used ?? 0))
}

async function refreshLive() {
  const live = new Map((await invoke<{ id: string; mb: number; ours: boolean; behind: boolean; away?: Session['away']; old?: string }[]>('live_sessions')).map((l) => [l.id, l]))
  for (const s of store.sessions) {
    if (s.agent || closing.has(s.id)) continue
    const l = live.get(s.id), mine = !!tabs[s.id]
    s.awake = !!l || mine
    s.mb = l?.mb ?? 0
    s.behind = mine && !!l?.behind
    if (!mine) s.run = l && !l.ours ? 'elsewhere' : 'off'
    s.away = l?.away ?? undefined
    s.old = mine ? (l?.old ?? undefined) : undefined
  }
  return live
}

type AgentMeta = { id: string; path: string; name: string; kind: string; model?: string; finished: boolean; age: number }
/** Sessions whose agents and current work are on screen, or that Muntin runs. */
function watched(): Session[] {
  const all = [...store.shown, store.peek?.cell].some((c) => c?.kind === 'monitor' && (c.view === 'overview' || c.view === 'agents'))
  const seen = visible().flatMap((s) => (s.parent ? store.get(s.parent) ?? [] : s))
  return [...new Set([...seen, ...store.sessions.filter((s) => tabs[s.id] || (all && s.awake))])]
}
async function refreshAgents() {
  await Promise.all(watched().filter((s) => s.path).map(async (s) => {
    for (const a of await invoke<AgentMeta[]>('list_agents', { path: s.path })) {
      let x = store.agents.find((y) => y.id === a.id)
      if (!x) { store.agents.push({ ...blank(a.id, s.folder, a.name), parent: s.id, kind: a.kind, path: a.path }); x = store.agents.at(-1)! }
      // An agent that was cut off never says that it finished.
      const running = !a.finished && s.awake && a.age < 30 * 60_000
      x.model = a.model
      x.awake = running
      x.status = running ? 'running' : 'idle'
      x.recent = running || a.age < 10 * 60_000
      if (Math.abs((x.modified ?? 0) - Date.now() + a.age) > 3000) x.modified = Date.now() - a.age
    }
  }))
  showCloud()
  for (const s of store.sessions) { handName(s); if (s.restart && !naming.has(s.id)) restart(s) }
}

const busy = new Set<string>()
const coming = new Map<string, Await>()
/** Shows messages as sent until the transcript has them. */
function queue(s: Session, text: string) {
  if (!s.queued?.length) coming.set(s.id, { since: Date.now(), done: new Set() })
  s.queued = [...(s.queued ?? []), text]
}
function arrive(s: Session, t: Transcript) { const w = coming.get(s.id); if (w && s.queued?.length) s.queued = arrived(s.queued, t.said, w) }
async function read(s: Session) {
  if (!s.path || busy.has(s.id)) return
  busy.add(s.id)
  try {
    let r = readers.get(s.id)
    const c = await invoke<{ rows: Hook[]; start: number; end: number; bad: number }>('read_transcript', { path: s.path, from: r?.end ?? null, tail: r?.tail ?? FIRST })
    const was = !r || r.t.stopped
    if (r && c.start !== r.end) { readers.delete(s.id); return } // Replaced by a shorter file: start over.
    if (!r) { r = { t: new Transcript(s.folder), end: 0, tail: FIRST }; readers.set(s.id, r); s.more = c.start > 0 }
    r.end = c.end
    if (!c.rows.length && !c.bad) return
    r.t.feed(c.rows, c.bad)
    brought.delete(s.id)
    s.turns = [...r.t.turns]
    // Its id is in use from now on, so Claude Code must be told to resume it.
    if (s.fresh && s.path && s.turns.length) s.fresh = false
    s.files = [...r.t.files].filter(Boolean)
    been(s, r.t)
    s.remote = r.t.remote || undefined
    s.waiting = r.t.queue.filter((q) => !q.startsWith('<')).length
    s.unreadable = r.t.unreadable
    if (r.t.title && !s.source) s.title = nameOr(s.id, r.t.title)
    arrive(s, r.t)
    if (tabs[s.id]) {
      if (r.t.stopped && !was) s.status = 'idle'
      if (!r.t.question && s.blocked && s.run === 'ready') unblock(s)
      if (s.unreadable) store.raw[s.id] = true
    }
  } catch (e) {
    if (!readers.get(s.id)) s.unreadable = true
    console.error(e)
  } finally { busy.delete(s.id) }
  // The end of a long session can be nothing but tool output. Go back until there is a message to show.
  const r = readers.get(s.id)
  // A few questions more, so there is something to scroll up to.
  const asked = s.turns.filter((t) => t.role === 'user').length
  if (r && s.more && (asked < 1 ? r.tail < FIRST * 64 : asked < 6 && r.tail < FIRST * 4)) await earlier(s)
  else if (r) s.loaded = true
}
async function earlier(s: Session) {
  const r = readers.get(s.id)
  if (!r || busy.has(s.id)) return
  busy.add(s.id)
  try {
    const tail = r.tail * 4
    const c = await invoke<{ rows: Hook[]; start: number; end: number; bad: number }>('read_transcript', { path: s.path, from: null, tail })
    const t = new Transcript(s.folder)
    t.feed(c.rows, c.bad)
    // The file keeps what was rewound until the next message.
    if (cutAt.has(s.id)) t.cut(cutAt.get(s.id)!)
    readers.set(s.id, { t, end: c.end, tail })
    s.turns = [...t.turns]
    arrive(s, t)
    s.files = [...t.files].filter(Boolean)
    been(s, t)
    s.remote = t.remote || undefined
    s.more = c.start > 0
  } finally { busy.delete(s.id) }
}
/** Where a conversation was rewound to, until its next message. */
const cutAt = new Map<string, string>()

/** Lets go of conversations that nobody has looked at for a while. They are read again when opened. */
const lookedAt = new Map<string, number>()
function forget() {
  const now = Date.now(), keep = new Set(store.allTabs().flatMap((t) => t.cells.flatMap((c) => (c?.kind === 'session' ? [c.id] : []))))
  for (const s of visible()) lookedAt.set(s.id, now)
  for (const id of readers.keys()) {
    const s = store.get(id)
    if (s && (tabs[id] || keep.has(id) || s.recent || s.queued?.length || tabs[s.parent ?? ''])) { lookedAt.set(id, now); continue }
    if (now - (lookedAt.get(id) ?? (lookedAt.set(id, now), now)) < 10 * 60_000) continue
    readers.delete(id)
    lookedAt.delete(id)
    if (s) Object.assign(s, { turns: [], loaded: undefined, more: undefined })
  }
}

/** Sessions whose terminal Muntin opened by itself. It closes again when the menu or question is gone. */
const lent = new Map<string, 'menu' | 'question'>()
function needTerminal(s: Session, why: string) {
  if (s.blocked === why) return
  if (!store.raw[s.id]) lent.set(s.id, 'question')
  s.blocked = why
  s.status = 'waiting'
  store.raw[s.id] ||= 'card'
  store.notify('needs', why, s.id)
}

function unblock(s: Session) {
  s.blocked = undefined
  if (s.status === 'waiting' && !s.ask) s.status = s.queued?.length || busyNow(tabs[s.id] ?? '') ? 'running' : 'idle'
}

function visible() {
  const look = store.tabs.find((t) => t.id === store.look)
  const cells: (Cell | null | undefined)[] = [...store.shown, store.peek?.cell, store.room ? { kind: 'session', id: prefs.manager } : null, ...(look ? store.view(look).cells : [])]
  return [...new Set(cells.flatMap((c) => (c?.kind === 'session' ? [c.id] : [])))].flatMap((id) => store.get(id) ?? [])
}

// Running

const checkSignIn = async () => { if (!about.missing) about.signedOut = (await invoke<boolean | null>('signed_in')) === false }

function terminalFor(tab: string, replay = false) {
  // What is shown again can hold questions to the terminal. They were answered long ago.
  let quiet = replay
  const term = createTerminal(tab, about.build, (data) => { if (!quiet) void put(tab, data).catch(() => {}) }, (cols, rows) => void invoke('resize_tab', { tab, cols, rows }))
  const onData = new Channel<ArrayBuffer>()
  let first = replay
  onData.onmessage = (b) => { if (first) { first = false; term.write(new Uint8Array(b), () => (quiet = false)) } else term.write(new Uint8Array(b)) }
  return { term, onData }
}

type Kept = { tab: string; cwd: string; session: string; cols: number; rows: number; busy: boolean }
/** Takes over the sessions that went on while no window was open. */
async function adopt(first: boolean): Promise<number> {
  return join(await invoke<Kept[]>('adopt_tabs', { first }))
}
async function join(all: Kept[]): Promise<number> {
  for (const k of all) {
    if (!store.get(k.session)) store.sessions.unshift({ ...blank(k.session, k.cwd, 'New session'), fresh: true })
    const s = store.get(k.session)!, { term, onData } = terminalFor(k.tab, true)
    term.resize(k.cols, k.rows)
    tabs[s.id] = k.tab
    Object.assign(s, { run: 'starting', awake: true, status: k.busy ? 'running' : 'idle' })
    await invoke('follow_tab', { tab: k.tab, onData })
    // Another size makes Claude Code draw everything again, also what was left out of the copy.
    await invoke('resize_tab', { tab: k.tab, cols: k.cols, rows: k.rows - 1 })
    setTimeout(() => { void invoke('resize_tab', { tab: k.tab, cols: term.cols, rows: term.rows }); void askedFirst(k.tab, 0) }, 1500)
    // Messages that Claude Code still holds.
    void read(s).then(() => { for (const q of readers.get(s.id)?.t.queue ?? []) { const p = q.startsWith('<') ? null : readPrompt(q); if (p && 'text' in p && !s.queued?.includes(p.text)) queue(s, p.text) } })
  }
  return all.length
}

/** Messages that wait until Claude Code has started. */
const waiting = new Map<string, string[]>()
const hold = (id: string, text: string) => void waiting.set(id, [...(waiting.get(id) ?? []), text])
/** What couldn't be sent goes back into the message box. Nothing that you wrote gets lost. */
function giveBack(s: Session) {
  const shown = s.queued ?? [], held = (waiting.get(s.id) ?? []).filter((t) => !shown.includes(t))
  waiting.delete(s.id)
  s.queued = []
  s.waiting = 0
  toBox(s.id, ...shown, ...held)
}
const toBox = (id: string, ...texts: string[]) => { if (texts.length) store.drafts[id] = [...texts, store.drafts[id]].filter(Boolean).join('\n\n') }

const starting = new Map<string, Promise<void>>()
/** Two messages in a row must not start Claude Code twice. */
function start(s: Session, o: { prompt?: string } = {}): Promise<void> {
  const id = s.id, on = starting.get(id)
  if (on || tabs[id]) { if (o.prompt) hold(id, o.prompt); return on ?? Promise.resolve() }
  const run = begin(s, o).finally(() => starting.delete(id))
  starting.set(id, run)
  return run
}
async function begin(s: Session, o: { prompt?: string }) {
  const copyOf = forks.get(s.id) ?? brought.get(s.id)
  await closing.get(s.id)
  if (about.missing) { giveBack(s); return fail(s.id, 'Install Claude Code first. Your message is still in the box.') }
  const live = await refreshLive()
  if (!copyOf && live.has(s.id)) { giveBack(s); return fail(s.id, s.away ? 'This session isn’t connected to this window. Use the button below the conversation.' : 'This session is open in another terminal. Continue in a copy, or close it there first.') }
  if (!(await mayStart(s))) { store.raw[s.id] = false; return giveBack(s) }
  void rest().catch(console.error)
  const tab = crypto.randomUUID()
  const { term, onData } = terminalFor(tab)
  if (ended[s.id]) { dropTerminal(ended[s.id]!); delete ended[s.id] }
  tabs[s.id] = tab
  s.run = 'starting'
  s.awake = true
  if (o.prompt) s.status = 'running'
  const v = checks.get(s.id)
  try {
    await invoke('open_tab', { tab, cols: term.cols, rows: term.rows, onData, start: {
      cwd: s.folder, prompt: o.prompt, fork: forks.has(s.id), resume: copyOf ?? (s.fresh ? undefined : s.id), sessionId: s.fresh ? s.id : undefined, verify: v && { claudeMd: v.claudeMd, memory: v.memory }, options: optionsFor(s.id), tools: prefs.tools, manager: prefs.manager === s.id ? prefs.managerNotes : undefined,
    } })
  } catch (e) { delete tabs[s.id]; dropTerminal(tab); s.run = 'off'; s.awake = false; s.status = 'idle'; giveBack(s); return fail(s.id, e) }
  if (about.signedOut) return needTerminal(s, 'Sign in to Claude Code here to start')
  // No SessionStart hook means that Claude Code is asking something first, such as whether to trust the folder.
  void askedFirst(tab, 3000)
}

/** Sessions that wait for the answer to what has to be decided before they start. */
const deciding = new Map<string, (servers: string[] | null | 'again') => void>()
/** Asks what Claude Code would ask in its terminal before it starts, and notes the answer where it looks. False: don't start. */
async function mayStart(s: Session, /** Nothing starts here, so its servers don't matter. */ trust = false): Promise<boolean> {
  for (;;) {
    // When something goes wrong here, Claude Code asks by itself, and its terminal shows.
    const b = await invoke<Before>('before_start', { folder: s.folder }).catch(() => null)
    if (!b || (b.trusted && (trust || !b.servers.length))) return true
    const why = b.trusted ? 'Which servers of this folder may start?' : 'Do you trust this folder?'
    Object.assign(s, { before: b, blocked: why, status: 'waiting' })
    store.notify('needs', why, s.id)
    const yes = await new Promise<string[] | null | 'again'>((r) => deciding.set(s.id, r))
    deciding.delete(s.id)
    Object.assign(s, { before: undefined, blocked: undefined, status: 'idle' })
    store.markRead(s.id)
    if (yes === 'again') continue
    if (!yes) return false
    try {
      if (!b.trusted) await invoke('trust_folder', { folder: s.folder })
      if (b.servers.length) await invoke('choose_servers', { folder: s.folder, yes, no: b.servers.map((x) => x.name).filter((n) => !yes.includes(n)) })
    } catch (e) { fail(s.id, e) }
    // Others may wait for the same answer.
    for (const again of [...deciding.values()]) again('again')
    return true
  }
}

/** Shows the terminal when Claude Code asks something before it starts. A long conversation only takes long to load. */
async function askedFirst(tab: string, after: number) {
  await pause(after)
  for (let i = 0, n = 0; i < 90; i++) {
    const s = sessionOf(tab)
    if (s?.run !== 'starting' || s.blocked) return
    n = asking(tab) ? n + 1 : 0
    // Without any sign of a question, only after a long wait.
    if (n > 2 || i === 89) return needTerminal(s, 'Claude Code is asking something before it starts')
    await pause(500)
  }
}
/** Without the choices left at their default. */
const optionsFor = (id: string) => Object.fromEntries(Object.entries($state.snapshot(prefs.options[id]) ?? {}).filter(([, v]) => v))
const closing = new Map<string, Promise<void>>()
/** Nothing is going on in it, seen or unseen, so its process can end. */
const free = (s: Session) => s.run === 'ready' && s.status === 'idle' && !s.ask && !s.blocked && !s.behind && !s.queued?.length && !store.raw[s.id] && !driving.has(s.id) && !waiting.has(s.id) && !store.agents.some((a) => a.parent === s.id && !a.cloud && a.status === 'running')
/** Ends an idle session's process, so its next message starts one with the new options. The conversation is kept. */
function restart(s: Session) {
  const tab = tabs[s.id], now = free(s)
  s.restart = !!tab && !now
  if (!tab || !now) return
  delete tabs[s.id]
  dropTerminal(tab)
  Object.assign(s, { run: 'off', awake: false, mb: 0 })
  closing.set(s.id, (async () => {
    await invoke('close_tab', { tab })
    for (let i = 0; i < 20 && (await refreshLive()).has(s.id); i++) await new Promise((r) => setTimeout(r, 150))
  })().catch(console.error).finally(() => closing.delete(s.id)))
}

function been(s: Session, t: Transcript) {
  const now = [...t.places].reverse()
  if (now.length !== s.places?.length || now[0] !== s.places[0]) s.places = now
}
function sleepers(): Session[] {
  // A manager that sleeps can't be told what came of its work.
  const waits = prefs.work.some((w) => w.state === 'working' || w.state === 'needs')
  return store.sessions.filter((s) => tabs[s.id] && free(s) && !s.remote && !later(s) && !(waits && s.id === prefs.manager)).sort((a, b) => (a.used ?? 0) - (b.used ?? 0))
}
const nap = (s: Session) => invoke<boolean>('rest_tab', { tab: tabs[s.id] })
/** Rests the session idle longest when too many are running. */
async function rest() {
  if (Object.keys(tabs).length < prefs.maxAwake) return
  for (const s of sleepers()) if (free(s) && await nap(s)) return
}
/** Minutes that each session has been idle and off screen. Counted, so the computer's own sleep doesn't add to them. */
const quiet = new Map<string, number>()
export async function restIdle() {
  const seen = new Set(store.shown.flatMap((c) => (c?.kind === 'session' ? [c.id] : []))), list = prefs.restAfter ? sleepers().filter((s) => !seen.has(s.id)) : []
  for (const id of quiet.keys()) if (!list.some((s) => s.id === id)) quiet.delete(id)
  for (const s of list) {
    const n = (quiet.get(s.id) ?? 0) + 1
    quiet.set(s.id, n)
    if (n > prefs.restAfter && free(s)) await nap(s)
  }
}

/** Waits while Claude Code asks something in the terminal. False when the session ended first. */
async function clear(s: Session, tab: string) {
  if (!asking(tab)) return true
  needTerminal(s, 'Claude Code is asking something. Your message goes after it.')
  while (tabs[s.id] === tab && asking(tab)) await new Promise((r) => setTimeout(r, 400))
  if (tabs[s.id] !== tab) return false
  Object.assign(s, { blocked: undefined, status: busyNow(tab) ? 'running' : 'idle' })
  store.raw[s.id] = false
  await new Promise((r) => setTimeout(r, 400))
  return true
}

/** Claude Code's own keys for this: Ctrl+X Ctrl+S. Unlike Ctrl+Enter, they work in any terminal. */
const SEND_NOW = '\x18\x13'
/** Asks Claude Code for the messages it holds, and takes them out of its input. */
async function takeBack(s: Session): Promise<string | undefined> {
  const tab = tabs[s.id], r = readers.get(s.id)
  if (!tab || !r || s.ask || s.blocked || asking(tab)) return
  const n = r.t.back.length, back = () => readers.get(s.id)?.t.back.slice(n) ?? []
  await put(tab, '\x1b[A')
  for (let i = 0; i < 12 && (!back().length || readers.get(s.id)?.t.queue.some((q) => !q.startsWith('<'))); i++) { await new Promise((d) => setTimeout(d, 120)); await read(s) }
  const text = back().map((t) => { const p = readPrompt(t); return p && 'text' in p ? p.text : t }).join('\n')
  // Ctrl+K and Ctrl+U clear to both sides of the cursor, a line at a time. Ctrl+C could stop the reply.
  const lines = Math.max(4, (text || (s.queued ?? []).join('\n')).split('\n').length + 2)
  await put(tab, '\x0b'.repeat(lines * 2) + '\x15'.repeat(lines * 2))
  if (!text) return ''
  s.queued = []
  s.waiting = 0
  return text
}

/** The last line that a command printed for each terminal. It stays there, so another command must not be taken for its cause. */
const noted = new Map<string, { command: string; text: string }>()
/** Shows what a command did where the conversation doesn't tell it: as a window, or a message. The terminal is for the rest. */
async function afterCommand(s: Session, tab: string, text: string) {
  if (/^\/(login|logout)\b/.test(text)) {
    store.raw[s.id] ||= 'card'
    // It goes again once the menu that opens now is gone.
    for (let i = 0; i < 40 && tabs[s.id] === tab; i++) { if (asking(tab)) { if (store.raw[s.id] === 'card') lent.set(s.id, 'menu'); return } await pause(250) }
    return
  }
  // Its screen belongs to the window from the start, so that nothing else takes it for a question.
  driving.add(s.id)
  // Not while it is on screen, where it has the size of its pane.
  if (visible().includes(s) && !store.raw[s.id]) stretch(tab, [140, 150])
  try { if (await followCommand(s, tab, text)) return } catch (e) { console.error(e) }
  if (commandOf(s)?.wait) store.menu = null
  stretch(tab, null)
  driving.delete(s.id)
}
/** The window that waits for or shows a command of this session. */
const commandOf = (s: Session) => (store.menu?.what === 'command' && store.menu.id === s.id ? store.menu : null)
/** Commands that show something of their own. What others do is in the conversation. */
const shows = /^\/(remote-control|rc|config|settings|permissions|allowed-tools|memory|hooks|agents|plugins?|status|usage|cost|stats|export|help|doctor|theme|ide|resume|output-style|statusline|keybindings|terminal-setup|mobile|privacy-settings|release-notes|autocompact|(model|effort|goal|skills|add-dir)$|btw\s)/
function awaitCommand(s: Session, text: string) { if (shows.test(text) && visible().includes(s) && !store.over) store.menu = { id: s.id, what: 'command', command: text.split(/\s/)[0]!, wait: true } }
/** True when a window took over. */
async function followCommand(s: Session, tab: string, text: string): Promise<boolean> {
  const before = s.turns.length, had = s.remote, command = text.split(/\s/)[0]!, phone = /^\/(remote-control|rc)$/.test(command)
  let waited = commandOf(s)?.wait
  const own = () => visible().includes(s) && (!store.over || !!commandOf(s))
  const open = (how: { mirror?: boolean; stay?: boolean; said?: string } = {}) => { store.menu = { id: s.id, what: 'command', command, ...how }; return true }
  const note = () => {
    // An answer of several lines is for the window.
    if (output(tab).split('\n').length > 3) return false
    const p = printed(tab), was = noted.get(tab)
    if (!p.text || p.text.length > 400 || (p.note && was?.text === p.text && was.command !== command)) return false
    noted.set(tab, { command, text: p.text })
    store.notify('note', p.text, s.id, true)
    return true
  }
  for (let i = 0; i < (phone ? 80 : 14); i++) {
    await pause(250)
    if (tabs[s.id] !== tab || store.raw[s.id] || s.status !== 'idle') return false
    // Closed before anything came: what comes is closed too.
    const left = waited && !commandOf(s)
    if (covered(tab)) {
      await pause(120)
      if (left) { await closeMenu(s.id); return false }
      if (own()) return open({ mirror: true })
      if (asking(tab)) { lent.set(s.id, 'menu'); store.raw[s.id] = 'card' }
      return false
    }
    if (i === 2 && !waited) { awaitCommand(s, text); waited = commandOf(s)?.wait }
    if (phone && i % 4 === 3) await read(s)
    if (phone && s.remote && s.remote !== had) { stretch(tab, null); driving.delete(s.id); if (own() && !left) store.menu = { id: s.id, what: 'command', command: '/remote-control' }; return true }
    if (i > 2) { const p = printed(tab); if (p.note && p.text.includes(command) && note()) return false }
    // The conversation tells it, unless only the command itself came.
    if (!phone && i > 3 && s.turns.length > before) { if (s.turns.at(-1)!.role === 'user' && output(tab)) break; return false }
  }
  if (note()) return false
  // It may have printed more than a message holds.
  if (/^\/(compact|clear|rename|goal)\b/.test(text) || (waited && !commandOf(s)) || !own()) return false
  const said = output(tab)
  return open(said ? { said } : { mirror: true, stay: true })
}

/** Sessions whose menu Muntin shows in its own window. */
const driving = new Set<string>()
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const key = { up: '\x1b[A', down: '\x1b[B', enter: '\r', esc: '\x1b' }
const press = (id: string, data: string) => { const tab = tabs[id]; if (!tab) throw 'This session has ended.'; return put(tab, data) }
const lines = (id: string) => (tabs[id] ? menuLines(tabs[id]) : [])
const menuNow = (id: string) => { const l = lines(id); return l.length ? readMenu(l) : null }
/** Presses a key and waits until the terminal has drawn the answer. */
async function act(id: string, data: string, ms = 1500): Promise<boolean> {
  const was = lines(id).join('\n'), end = Date.now() + ms
  await press(id, data)
  let now = was
  while (Date.now() < end) {
    await pause(35)
    now = lines(id).join('\n')
    // Drawn in several parts, so it must hold still.
    if (now !== was) { await pause(45); if (lines(id).join('\n') === now) return true }
  }
  // Some menus never hold still, such as while servers connect.
  return now !== was
}
async function openMenu(s: Session, command: string): Promise<Choices> {
  if (s.ask || s.blocked) throw 'Answer Claude first.'
  if (s.run === 'elsewhere') throw 'This session is open in another terminal.'
  let up = !!tabs[s.id]
  if (!up) void start(s).finally(() => (up = true))
  while (!up && !s.blocked) await pause(50)
  for (let i = 0; i < 150 && s.run === 'starting' && !s.blocked; i++) await pause(200)
  const tab = tabs[s.id]
  if (!tab || s.run !== 'ready' || s.blocked) throw 'Claude Code didn’t start.'
  for (let i = 0; i < 20 && !glance(tab).ready; i++) await pause(150)
  if (s.status !== 'idle' || !glance(tab).ready) throw 'This is available when the reply has finished.'
  driving.add(s.id)
  try {
    // Just after a start, keys can get lost. So Enter waits until the command stands in the box.
    for (let go = 0; go < 4 && typed(tab) !== command; go++) {
      if (typed(tab)) { await press(s.id, '\x0b\x15'.repeat(6)); await pause(150) }
      await press(s.id, command)
      for (let i = 0; i < 20 && typed(tab) !== command; i++) await pause(80)
    }
    if (typed(tab) !== command) throw 'Claude Code didn’t take the command. Try again.'
    await pause(200)
    for (let i = 0; i < 90; i++) {
      if (i % 25 === 0 && typed(tab) === command) await press(s.id, key.enter)
      await pause(80)
      if (menuNow(s.id)) { await pause(60); const m = menuNow(s.id); if (m) return m }
    }
    throw 'Claude Code didn’t open this menu.'
  } catch (e) { await closeMenu(s.id); throw e }
}
async function closeMenu(id: string) {
  const tab = tabs[id]
  for (let i = 0; tab && i < 6 && covered(tab); i++) await act(id, key.esc, 700)
  if (tab) stretch(tab, null)
  driving.delete(id)
}
/** Finds a line with the arrow keys. `is` gets the line under the cursor. */
async function seek(id: string, is: (line: string) => boolean, way: string, most: number): Promise<boolean> {
  const first = pointed(lines(id))
  for (let i = 0; i <= most; i++) {
    const l = pointed(lines(id))
    if (l === undefined) return false
    if (is(l)) return true
    if (!(await act(id, way, 500)) || (i && pointed(lines(id)) === first && !is(first ?? ''))) return false
  }
  return false
}
const messageOf = (s: Session, turn: string) => { const t = s.turns.find((x) => x.id === turn); return t?.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n') ?? '' }

const seen = new Map<string, { asks: number; clear: number; next?: boolean }>()
/** Reads the terminals for what no hook reports: the permission mode, and menus or questions nobody sees. */
function watch() {
  for (const [id, tab] of Object.entries(tabs)) {
    const s = store.get(id)
    if (!s || s.run !== 'ready') continue
    const g = glance(tab), menu = asking(tab), was = seen.get(id) ?? { asks: 0, clear: 0 }
    const now = { asks: menu ? was.asks + 1 : 0, clear: g.ready ? was.clear + 1 : 0, next: was.next }
    if (s.canBack !== g.canBack) s.canBack = g.canBack
    if (g.mode && g.mode !== s.mode) {
      s.mode = g.mode
      // A mode chosen for this session follows, so it is the same after a restart.
      if (now.next && prefs.options[id]?.mode) { prefs.options[id].mode = g.mode; savePrefs() }
      now.next = false
    }
    // A request held for Muntin's buttons is in the terminal too.
    if (now.asks >= 3 && !driving.has(id) && !s.ask && !s.blocked && !store.raw[id] && Date.now() - (s.askedAt ?? 0) > 2500) needTerminal(s, 'Claude Code is asking something')
    if (now.clear >= 2 && lent.has(id)) {
      lent.delete(id)
      if (s.blocked) unblock(s)
      store.raw[id] = false
    }
    if (now.clear >= 2 && s.status === 'waiting' && !s.ask) unblock(s)
    seen.set(id, now)
  }
  for (const id of seen.keys()) if (!tabs[id]) { seen.delete(id); lent.delete(id) }
  const open = new Set(Object.values(tabs))
  for (const m of [lanes, says]) for (const tab of m.keys()) if (!open.has(tab)) m.delete(tab)
}

/** One message at a time, so that two can't mix. */
const says = new Map<string, Promise<unknown>>()
function type(s: Session, text: string, now = false): Promise<void> {
  const tab = tabs[s.id]!, next = (says.get(tab) ?? Promise.resolve()).then(() => enter(sessionOf(tab) ?? s, tab, text, now))
  // Text that arrives together with the Enter would be added to this message.
  says.set(tab, next.catch(() => {}).then(() => pause(200)))
  return next
}
/** Types a message into the running session as a paste, so line breaks don't send it early. */
async function enter(s: Session, tab: string, text: string, now: boolean) {
  if (tabs[s.id] !== tab || !(await clear(s, tab))) {
    // When the session ended, everything that waited has been given back already.
    const at = s.queued?.indexOf(text) ?? -1
    if (at >= 0) { s.queued = s.queued!.toSpliced(at, 1); toBox(s.id, text) }
    return
  }
  const clean = text.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
  const slash = /^\/\S/.test(clean) && !clean.includes('\n')
  if (slash) await put(tab, plain(clean))
  else for (const [i, part] of keystrokes(clean).entries()) {
    if (i) await new Promise((r) => setTimeout(r, 25))
    await put(tab, `\x1b[200~${part.replaceAll('\n', '\r')}\x1b[201~`)
  }
  await new Promise((r) => setTimeout(r, 180))
  await put(tab, now && !slash ? SEND_NOW : '\r')
  // Most commands open a menu, which only the terminal can show.
  if (slash) return void afterCommand(s, tab, plain(clean))
  if (s.status === 'idle') {
    s.status = 'running'
    setTimeout(() => { if (s.queued?.includes(text) && !s.ask && tabs[s.id] === tab) { store.raw[s.id] ||= 'card'; store.notify('needs', 'Your message may not have been sent. Check the terminal.', s.id); s.queued = [] } }, 15_000)
  }
}

/** Sends a message, and starts Claude Code first if it has to. */
async function deliver(s: Session, text: string, now = false) {
  const slash = /^\/\S/.test(text)
  if (!slash) queue(s, text)
  else if (!tabs[s.id]) awaitCommand(s, text)
  if (tabs[s.id] && s.run === 'ready') return type(s, text, now)
  // The command line has a length limit, so a very long message waits until the session is ready.
  // One with a paste waits too, so that Claude Code knows which part was pasted. A command that
  // Claude Code runs by itself never says that it is done, so it is typed as well.
  if (!slash && text.length < 8000 && !marked(text) && !waiting.has(s.id)) return start(s, { prompt: text })
  hold(s.id, text)
  return start(s)
}

/** It exists only here: nothing was sent, so Claude Code doesn't know it. */
const unwritten = (id: string) => !!store.get(id)?.fresh && !tabOf(id)
function blankIn(folder: string, id: string = crypto.randomUUID()) {
  const s = { ...blank(id, folder, 'New session'), fresh: true }
  store.sessions.unshift(s)
  return s.id
}

const driver: Driver = {
  sendNow(id) { const tab = tabs[id], s = store.get(id); if (tab && s && !s.ask && !s.blocked && !asking(tab)) void put(tab, SEND_NOW).catch((e) => fail(id, e)) },
  takeBack: async (id) => { const s = store.get(id); return s && takeBack(s) },
  async send(id, text, images, now) {
    const s = store.get(id)
    if (!s) return
    if (s.ask || s.blocked || s.run === 'elsewhere') { toBox(id, text); if (images.length) store.pictures[id] = images; return }
    let full = text
    try {
      const paths = await Promise.all(images.map(async (src) => invoke<string>('save_image', await (await fetch(src)).arrayBuffer())))
      full = [text, ...paths].filter(Boolean).join('\n')
    } catch (e) { toBox(id, text); store.pictures[id] = images; return fail(id, e) }
    for (const src of images) URL.revokeObjectURL(src)
    await deliver(s, full, now).catch((e) => { giveBack(s); fail(id, e) })
  },
  async answer(id, answer) {
    const s = store.get(id)
    const a = s?.ask
    if (!s || !a) return
    settle(s, a.request)
    if (!s.ask) store.markRead(id)
    if (a.cloud) answered(s, a, answer)
    const ok = await invoke<boolean>('answer_permission', { request: a.request, allow: answer !== 'denied', rules: answer === 'always' && !a.cloud ? a.rules : null, input: null, message: null })
    if (!ok) store.notify('failed', 'That request was already answered or withdrawn.', id)
  },
  async respond(id, reply) {
    const s = store.get(id), a = s?.ask
    if (!s || !a) return
    settle(s, a.request)
    if (!s.ask) store.markRead(id)
    const rules = 'mode' in reply ? [{ type: 'setMode', mode: reply.mode, destination: 'session' }] : null
    const ok = await invoke<boolean>('answer_permission', { request: a.request, allow: !('no' in reply), rules, input: 'answers' in reply ? { ...a.input, answers: reply.answers } : (a.input ?? null), message: 'no' in reply ? reply.no : null })
    if (!ok) store.notify('failed', 'That was already answered or withdrawn.', id)
  },
  nextMode(id) {
    const s = store.get(id), tab = tabs[id]
    if (!s || s.ask || s.blocked || (tab && (s.run !== 'ready' || asking(tab)))) return
    if (tab) { seen.set(id, { asks: 0, clear: 0, next: true }); return void put(tab, '\x1b[Z').catch((e) => fail(id, e)) }
    const all = sessionChoices.mode.map(([v]) => v as string), at = all.indexOf(prefs.options[id]?.mode ?? '')
    store.setOptions(id, { mode: all[(at + 1) % all.length] })
  },
  background(id) { const s = store.get(id), tab = tabs[id]; if (s?.canBack && tab && !asking(tab)) void put(tab, '\x02').catch((e) => fail(id, e)) },
  files: (folder) => invoke('list_files', { folder }),
  added: (folder, agent) => (agent === 'codex' ? addedToCodex(folder) : invoke('list_commands', { folder })),
  keep: async (file) => invoke('save_copy', await file.arrayBuffer(), { headers: { name: encodeURIComponent(file.name) } }),
  verify(id, draft) {
    const s = store.get(id)!
    if (s.agent) return verifyCodex(id, draft)
    checks.set(id, draft)
    void deliver(s, `${draft.instruction}\n\n${draft.excerpt}`).catch((e) => fail(id, e))
  },
  sleep(id) { const tab = tabs[id]; if (tab) void invoke('close_tab', { tab }) },
  stop(id) { const tab = tabs[id]; if (tab) void put(tab, '\x1b') },
  boxed: (id) => !!tabs[id] && glance(tabs[id]).ready,
  closeMenu,
  async rewindTo(id, turn) {
    const s = store.get(id)!, text = messageOf(s, turn)
    // The same words can have been sent more than once.
    const same = s.turns.filter((t) => t.role === 'user' && standsFor(messageOf(s, t.id), text)), nth = same.length - same.findIndex((t) => t.id === turn)
    await openMenu(s, '/rewind')
    try {
      let met = 0
      if (!(await seek(id, (l) => standsFor(l, text) && ++met === nth, key.up, 120))) throw 'Claude Code keeps no point to go back to for this message.'
      await act(id, key.enter, 2500)
      const m = menuNow(id)
      if (!m?.options.some((o) => /^(Restore|Summarize)/.test(o))) throw 'Claude Code’s rewind menu looks different in this version. Use it in the terminal.'
      return m
    } catch (e) { await closeMenu(id); throw e }
  },
  async rewind(id, turn, option) {
    const s = store.get(id)!, tab = tabs[id], text = messageOf(s, turn), back = saidIn(s.turns.find((t) => t.id === turn)), r = readers.get(id), cuts = r?.t.cuts ?? 0
    try {
      if (!tab || !(await seek(id, (l) => { const t = l.replace(/^\d+\.\s+/, ''); return t === option || (option.startsWith('Summarize') && t.startsWith(option)) }, key.down, 8))) throw 'Claude Code’s menu has changed. Nothing was rewound.'
      await act(id, key.enter, 4000)
      if (option.startsWith('Summarize')) {
        s.status = 'running'
        for (let i = 0, still = 0; i < 1200 && tabs[id] === tab && still < 12; i++) { await pause(250); await read(s); if ((readers.get(id)?.t.cuts ?? 0) > cuts) break; still = i > 12 && glance(tab).ready && !busyNow(tab) ? still + 1 : 0 }
        s.status = 'idle'
      }
      for (let i = 0; i < 40 && !glance(tab).ready; i++) await pause(100)
      await pause(200)
      if (/conversation/i.test(option) && !option.startsWith('Summarize') && r) { r.t.cut(turn); cutAt.set(id, turn); s.turns = [...r.t.turns]; s.files = [...r.t.files] }
      // Claude Code puts the message back into its own box. It belongs in Muntin's.
      if (typed(tab)) {
        await press(id, '\x0b'.repeat(text.split('\n').length + 3) + '\x15'.repeat(text.split('\n').length * 2 + 4) + '\x7f')
        toBox(id, back)
      }
    } finally { await closeMenu(id) }
  },
  signIn(id) {
    driver.command(id, '/login')
  },
  command(id, text) {
    const s = store.get(id)
    if (!s || s.ask || s.blocked || s.run === 'elsewhere') return
    void deliver(s, text).catch((e) => fail(id, e))
  },
  rename(id, name) {
    const s = store.get(id)
    if (!s || s.run === 'elsewhere') return
    s.title = name
    // One that runs may be busy, so it gets the name when it is free. Others are started for it.
    if (!tabs[id]) return driver.command(id, `/rename ${name}`)
    prefs.names[id] = name; savePrefs(); handName(s)
  },
  setOptions(id) { const s = store.get(id); if (s) restart(s) },
  renew(ids) { for (const id of ids) { const s = store.get(id); if (s?.old) { restart(s); if (!s.restart) s.old = undefined } } },
  install() { void invoke('install_claude').catch((e) => fail(undefined, e)) },
  terminal(id) {
    const s = store.get(id)
    if (!s) return
    if (s.run === 'elsewhere') return fail(id, 'This session is open in another terminal.')
    const tab = tabs[id]
    // Back from the whole pane while Claude Code still asks: it goes on as a card.
    if (store.raw[id] === true && tab && asking(tab)) { if (!lent.has(id)) lent.set(id, 'question'); store.raw[id] = 'card'; return }
    // From the card to the whole pane, which only closes by itself if the card would.
    if (store.raw[id] === 'card') { store.raw[id] = true; return }
    store.raw[id] = !store.raw[id]
    if (store.raw[id] && !tabs[id]) void start(s)
  },
  closeCard(id) {
    const tab = tabs[id]
    // This leaves the menu too, so it doesn't wait there unseen.
    if (tab && asking(tab)) void put(tab, '\x1b')
    lent.delete(id)
    store.raw[id] = false
  },
  begin(id, servers) { deciding.get(id)?.(servers) },
  async takeOver(id) {
    const r = await invoke<{ tabs: Kept[]; held?: string }>('take_over', { restart: store.get(id)?.away === 'stuck' })
    await join(r.tabs)
    await refreshLive()
    if (r.held && store.get(id)?.run === 'elsewhere') throw r.held
  },
  copy(id) {
    const s = store.get(id)
    if (!s) return
    // The copy gets its own id when it starts. Until then a placeholder holds its place.
    const c = { ...blank(crypto.randomUUID(), s.folder, `Copy of ${s.title}`), turns: s.turns }
    store.sessions.unshift(c)
    replace(id, c.id)
    forks.set(c.id, id)
    if (prefs.options[id]) prefs.options[c.id] = { ...$state.snapshot(prefs.options[id]), worktree: undefined }
    void start(store.get(c.id)!)
  },
  bring(id) {
    const s = store.get(id)
    if (!s || !own(s)) return
    // As with a copy, its id is known when it has started.
    const c = { ...blank(crypto.randomUUID(), s.folder, s.title), turns: [...s.turns] }
    store.sessions.unshift(c)
    replace(id, c.id)
    brought.set(c.id, id)
    void start(store.get(c.id)!)
  },
  async earlier(id) { const s = store.get(id); if (s) await earlier(s).catch((e) => fail(id, e)) },
  create(folder, beside, options, agent) {
    const id = agent === 'codex' ? blankCodex(folder) : blankIn(folder)
    if (options) { prefs.options[id] = options; savePrefs() }
    store.show(id, beside ? 'split' : (store.switcher ?? 'replace'))
    return id
  },
  attention(urgent) { void getCurrentWindow().requestUserAttention(urgent ? UserAttentionType.Critical : UserAttentionType.Informational) },
  makeFolder: (name) => invoke('new_workspace', { name }),
  async chooseFolder(agent) {
    const folder = await open({ directory: true, title: 'Start a session in' })
    if (folder) driver.create(folder, false, undefined, agent)
    else store.switcher = null
  },
  pickFolder: (title) => open({ directory: true, title }),
  link: (url) => void openUrl(url),
}
/** What can be done with a session in the cloud. The rest needs a program on this computer. */
const inCloud: Partial<Driver> = {
  async send(id, text, images) {
    const s = store.get(id)!, back = (e: unknown) => { toBox(s.id, text); if (images.length) store.pictures[s.id] = images; fail(s.id, e) }
    if (images.length) return back('Pictures can’t go to the cloud. Your message is still in the box.')
    if (s.queued?.length || s.blocked) return back('The last message is still on its way. This one is in the box.')
    s.queued = [text]
    try {
      if (own(s)) await sendOwn(s, text)
      else if (await mayStart(s, true)) await startOwn(s, text)
      else toBox(s.id, text)
    } catch (e) { back(e) } finally { s.queued = [] }
  },
  rename: renameOwn,
}
/** Sends each request to the program that runs the session. */
const both = { ...driver }
for (const k of perSession) (both as any)[k] = (id: string, ...rest: unknown[]) => {
  const s = store.get(id)
  if (s && (own(s) || (k === 'send' && goesUp(s)))) return (inCloud as any)[k]?.(id, ...rest)
  return ((s?.agent === 'codex' ? codex : driver) as any)[k](id, ...rest)
}
/** Copies that have no id of their own yet, and what they are copies of. */
const forks = new Map<string, string>()
/** Sessions that came from the cloud, and which. Claude Code saves one with its first message here. Until then it has to be fetched again. */
const brought = new Map<string, string>()

/** Puts one session where another was shown. */
function replace(from: string, to: string) {
  const swap = (c: Cell | null): Cell | null => (c?.kind === 'session' && c.id === from ? { kind: 'session', id: to } : c)
  store.cells = store.cells.map(swap)
  store.tabs = store.tabs.map((t) => ({ ...t, cells: t.cells.map(swap) }))
  if (store.peek) store.peek = { ...store.peek, cell: swap(store.peek.cell)! }
  store.raw[to] = store.raw[from] ?? false
  store.raw[from] = false
}

/** What belongs to a session follows it when it goes on under another id. */
function follow(from: Session, to: Session) {
  for (const map of [store.drafts, store.pasted, store.pictures] as Record<string, unknown>[]) if (from.id in map) { map[to.id] = map[from.id]; delete map[from.id] }
  followManager(from.id, to.id)
  if (prefs.options[from.id]) { prefs.options[to.id] = { ...$state.snapshot(prefs.options[from.id]) }; savePrefs() }
  for (const map of [waiting, coming] as Map<string, any>[]) if (map.has(from.id)) { map.set(to.id, map.get(from.id)); map.delete(from.id) }
  Object.assign(to, { queued: from.queued, waiting: from.waiting, status: from.status })
  Object.assign(from, { queued: [], waiting: 0, status: 'idle', blocked: undefined })
}

// Events

/** Whether this account can use auto mode, as far as any session has shown. */
let autoSeen = false
function describe(e: Hook, s: Session): { blocks: Block[]; line: string } {
  const input = e.tool_input ?? {}, name = String(e.tool_name)
  const shown = toolBlock(name, input, s.folder)
  const rule = !Array.isArray(e.permission_suggestions) || !e.permission_suggestions.length
  if (name === 'AskUserQuestion' && Array.isArray(input.questions)) return { line: String(input.questions[0]?.question ?? 'Claude has a question for you'), blocks: [{ t: 'question', questions: input.questions }] }
  if (name === 'ExitPlanMode') return { line: 'Claude’s plan is ready for you to approve', blocks: [{ t: 'plan', text: String(input.plan ?? ''), auto: autoSeen }] }
  if (name === 'Bash' || name === 'PowerShell') return { line: String(input.command), blocks: [{ t: 'ask', command: String(input.command), reason: input.description ?? `Runs in ${s.folder}`, noAlways: rule }] }
  const cloud = askText(name, input)
  if (cloud) return { line: cloud.line, blocks: [{ t: 'ask', command: cloud.command, reason: cloud.reason }] }
  const own = name.startsWith('mcp__muntin__') && asked(name.slice(13), input)
  if (own) return { line: own, blocks: [{ t: 'ask', command: own, reason: 'Asked by the manager', noAlways: rule }] }
  if (shown.t === 'diff') return { line: `Edit ${shown.file}`, blocks: [shown, { t: 'ask', command: `Edit ${shown.file}`, reason: `In ${s.folder}${alsoChanged(s, input.file_path)}`, noAlways: rule }] }
  if (name === 'Write' && shown.t === 'tool') return { line: `Write ${shown.arg}`, blocks: [{ t: 'code', lang: shown.arg, text: String(input.content ?? '') }, { t: 'ask', command: `Write ${shown.arg}`, reason: `In ${s.folder}${alsoChanged(s, input.file_path)}`, noAlways: rule }] }
  return { line: name, blocks: [{ t: 'ask', command: `${name}\n${JSON.stringify(input, null, 2)}`, reason: `In ${s.folder}`, noAlways: rule }] }
}

const doing = (s: Session, status: Session['status']) => { if (s.ask) s.under = status; else s.status = status }
/** Takes an answered or withdrawn request away and shows the next one. */
function settle(s: Session, request: string) {
  if (s.ask?.request !== request) { s.asks = s.asks?.filter((a) => a.request !== request); return }
  s.ask = s.asks?.shift()
  s.askedAt = Date.now()
  if (!s.ask) s.status = s.under ?? 'running'
}

/** Sessions that are open, each with what its agents did. */
const editors = () => [...store.sessions.filter((s) => s.awake), ...store.agents.filter((a) => store.get(a.parent!)?.awake).map((a) => ({ id: a.parent!, folder: a.folder, turns: a.turns }))]
const told = new Set<string>()
function watchFiles() {
  // An edit is in the transcript before it is allowed.
  for (const c of clashes(editors().filter((e) => !store.get(e.id)?.ask), Date.now(), told)) store.notify('conflict', `${c.path} was also changed by “${store.get(c.other)?.title}” in the last minutes.`, c.id, true)
}
/** Another open session that changed this file a short time ago. */
function alsoChanged(s: Session, path: unknown): string {
  if (typeof path !== 'string') return ''
  const key = fileKey(s.folder, path), other = editors().find((e) => e.id !== s.id && edits(e, Date.now() - 20 * 60_000).has(key))
  return other ? `. “${store.get(other.id)?.title}” changed this file in the last minutes` : ''
}

/** Says which agent asks. Its request can arrive before the list of agents has it. */
async function nameAgent(s: Session, request: string, agent: string, kind: string) {
  const known = () => store.get(`agent-${agent}`)?.title
  for (let i = 0; i < 10 && !known(); i++) await new Promise((r) => setTimeout(r, 300))
  const a = [s.ask, ...(s.asks ?? [])].find((x) => x?.request === request)
  for (const b of a?.blocks ?? []) if (b.t === 'ask') b.reason = `Asked by the agent “${known() ?? kind}”. ${b.reason}`
}

/** `old`: an earlier window has shown it already. */
function onHook(tab: string, e: Hook, request?: string, old = false) {
  const notify: typeof store.notify = (...a) => { if (!old) store.notify(...a) }
  let s = sessionOf(tab)
  if (!s) return
  const id = String(e.session_id ?? s.id)
  if (e.hook_event_name === 'SessionStart') {
    if (id !== s.id) {
      // /clear and copies continue under a new id.
      const old = s
      const cloud = brought.get(old.id)
      if (!store.get(id)) store.sessions.unshift({ ...blank(id, old.folder, forks.has(old.id) || cloud ? old.title : 'New session'), status: 'idle' })
      s = store.get(id)!
      s.view = old.view ?? old.id
      old.view = crypto.randomUUID()
      delete tabs[old.id]
      tabs[id] = tab
      old.run = 'off'
      replace(old.id, id)
      follow(old, s)
      if (cloud) {
        Object.assign(s, { turns: old.turns, loaded: true })
        brought.set(id, cloud)
        void invoke<Code | null>('cloud_code', { folder: s.folder }).then((c) => { if (c?.branch) store.notify('note', `It is here now, and ${old.folder} is on branch ${c.branch}.`, id, true) }).catch(console.error)
      }
      if (forks.delete(old.id) || brought.delete(old.id)) { delete prefs.options[old.id]; store.sessions = store.sessions.filter((x) => x.id !== old.id) }
    }
    s.path = typeof e.transcript_path === 'string' ? e.transcript_path : s.path
    // A session in its own worktree runs in that folder.
    if (s.fresh && typeof e.cwd === 'string') s.folder = e.cwd
    s.run = 'ready'
    s.awake = true
    if (s.blocked) { s.blocked = undefined; store.raw[s.id] = false; if (s.queued?.length) s.status = 'running'; else s.status = 'idle' }
    const held = waiting.get(s.id)
    if (held) {
      const to = s
      waiting.delete(s.id)
      // Just after a start, keys can get lost. What is sent meanwhile goes behind these.
      says.set(tab, pause(700))
      for (const text of held) void type(to, text).catch((x) => fail(to.id, x))
    }
    return
  }
  if (!e.hook_event_name && e.version) return onStatus(s, e)
  if (e.permission_mode === 'auto') autoSeen = true
  switch (e.hook_event_name) {
    case 'UserPromptSubmit': s.signedOut = false; cutAt.delete(s.id); if (s.blocked && s.run === 'ready') unblock(s); doing(s, 'running'); s.modified = s.used = Date.now(); s.when = 'now'; break
    case 'PermissionRequest':
      if (!request) { needTerminal(s, 'Claude Code needs a choice'); break }
      {
        const d = describe(e, s)
        const a: Ask = { request, blocks: d.blocks, rules: e.permission_suggestions, input: e.tool_input }
        if (goesAhead(s, e.tool_name, a)) { void invoke('answer_permission', { request, allow: true, rules: null, input: null, message: null }); break }
        if (a.cloud) void Promise.resolve().then(() => explain(s, request))
        if (s.ask) s.asks = [...(s.asks ?? []), a]
        else { s.under = s.status; s.ask = a; s.askedAt = Date.now(); s.status = 'waiting' }
        if (e.agent_id) void nameAgent(s, request, String(e.agent_id), String(e.agent_type ?? 'agent'))
        // Still open, so it is worth saying again.
        store.notify('needs', d.line.split('\n')[0]!, s.id, false, request)
      }
      break
    // Requests that this ends close themselves. An agent's request stays open.
    case 'Interrupt': doing(s, 'idle'); if (!old) void unsend(s); break
    case 'Stop':
      about.signedOut = false
      if (s.blocked && s.run === 'ready') unblock(s)
      doing(s, 'idle')
      notify('reply', String(e.last_assistant_message ?? '').replaceAll(/[*`#]/g, '').trim().slice(0, 240), s.id)
      break
    case 'StopFailure':
      doing(s, 'idle')
      if (e.error === 'authentication_failed') s.signedOut = about.signedOut = true
      notify(e.error === 'rate_limit' ? 'limit' : 'failed', String(e.last_assistant_message ?? e.error ?? 'The reply stopped with an error.').slice(0, 240), s.id)
      break
    case 'Notification':
      if (e.notification_type === 'auth_success') { about.signedOut = false; if (s.run === 'ready') store.raw[s.id] = false; break }
      if ((e.notification_type === 'permission_prompt' && !s.ask) || String(e.notification_type).startsWith('elicitation_') && String(e.notification_type).endsWith('dialog')) needTerminal(s, String(e.message ?? 'Claude Code needs a choice'))
      break
  }
}

/** Stopping before the first word puts the prompt back in Claude Code's input. Move it to Muntin's. */
async function unsend(s: Session) {
  await new Promise((r) => setTimeout(r, 600))
  await read(s)
  const r = readers.get(s.id), tab = tabs[s.id]
  if (!r || !tab || s.status !== 'idle' || r.t.stopped) return
  const text = r.t.takeBack()
  if (text === undefined) return
  s.turns = [...r.t.turns]
  await put(tab, '\x03') // With text in the input, one Ctrl+C clears it.
  toBox(s.id, text)
}

function onStatus(s: Session, e: Hook) {
  s.model = e.model?.display_name ?? s.model
  s.effort = e.effort?.level ?? s.effort
  s.context = Math.round(e.context_window?.used_percentage ?? s.context)
  // The line is also drawn without a new reply, and then has the numbers of the last one.
  const same = JSON.stringify(e.rate_limits ?? null), before = lastLimits.get(s.id)
  if (same === before || same === 'null') return
  lastLimits.set(s.id, same)
  const parts = ([['five_hour', 300], ['seven_day', 10_080]] as const).filter(([p]) => typeof e.rate_limits[p]?.used_percentage === 'number')
  for (const [part, minutes] of parts) {
    const l = e.rate_limits[part]
    reading({ key: `claude ${minutes}`, agent: 'claude', name: limitName(minutes), used: Math.round(l.used_percentage), reset: typeof l.resets_at === 'number' ? l.resets_at * 1000 : 0, length: minutes * 60_000 }, before !== undefined)
  }
  named('claude', parts.map(([, minutes]) => `claude ${minutes}`))
}
const lastLimits = new Map<string, string>()

// Starting up

const PLACE = 'muntin.window'
/** The sessions that were on screen last time. */
const lastTime = (): string[] => [...(localStorage.getItem(PLACE) ?? '').matchAll(/"kind":"session","id":"([^"]+)"/g)].map((m) => m[1]!)
function restore() {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE) ?? '{}')
    // New sessions with a message that wasn't sent yet.
    for (const f of Array.isArray(p.fresh) ? p.fresh : []) if (typeof f?.id === 'string' && typeof f.folder === 'string' && !store.get(f.id)) f.agent === 'codex' ? store.codex.on && blankCodex(f.folder, f.id) : blankIn(f.folder, f.id)
    // Before there were tabs, the one layout was saved by itself.
    const tabs = (Array.isArray(p.tabs) ? p.tabs : [p]).flatMap((t: Partial<WorkTab>) => (validTree(t?.tree) ? [{
      id: typeof t.id === 'string' ? t.id : crypto.randomUUID(), name: typeof t.name === 'string' ? t.name : '', tree: t.tree, at: Number(t.at) || 0,
      cells: Array.from({ length: SLOTS }, (_, i) => { const c = t.cells?.[i]; return c && (c.kind !== 'session' || store.get(c.id)) ? c : null }),
    }] : []))
    const start = store.start
    // Something opened in the first seconds stays in front.
    const now = store.shown.some((c) => c) ? store.allTabs().find((t) => t.id === store.tab) : undefined
    if (tabs.length) store.useTabs(now ? [...tabs, now] : tabs, now ? now.id : p.tab)
    store.start = start
    for (const [id, d] of Object.entries(p.drafts ?? {})) if (typeof d === 'string') store.drafts[id] = d
    for (const [id, d] of Object.entries(p.pasted ?? {})) if (Array.isArray(d) && d.every((x) => typeof x === 'string')) store.pasted[id] = d
  } catch { /* Start empty. */ }
}

/** The taskbar button follows Windows' light or dark mode. */
async function paintIcon(dark: boolean) {
  const n = 64, img = new Image(n, n)
  img.src = `data:image/svg+xml,${encodeURIComponent((dark ? darkMark : lightMark).replace('<svg ', `<svg width="${n}" height="${n}" `))}`
  await img.decode()
  const c = new OffscreenCanvas(n, n).getContext('2d')!
  c.drawImage(img, 0, 0)
  await getCurrentWindow().setIcon(await Picture.new(new Uint8Array(c.getImageData(0, 0, n, n).data), n, n))
}

/** Sessions that closing Muntin would cut off. Claude Code's go on by themselves, unless a message still waits here. */
const cutOff = (all = false) => store.sessions.filter((s) => tabs[s.id] && (all ? s.status !== 'idle' : waiting.has(s.id))).length + working()

export async function connect() {
  let place: object | undefined, saving: ReturnType<typeof setTimeout> | undefined
  const savePlace = () => { clearTimeout(saving); if (place) try { localStorage.setItem(PLACE, JSON.stringify(place)) } catch (e) { console.error(e) } }
  store.goLive(both)
  loadLimits()
  await connectSettings()
  setInterval(watch, 400)
  setInterval(() => void restIdle().catch(console.error), 60_000)
  if (!mac) {
    const dark = matchMedia('(prefers-color-scheme: dark)'), paint = () => void paintIcon(dark.matches).catch(console.error)
    dark.addEventListener('change', paint)
    paint()
  }
  await Promise.all([
    listen<{ tab: string; event: Hook; request?: string; old?: boolean }>('hook', ({ payload: p }) => onHook(p.tab, p.event, p.request ?? undefined, p.old)),
    listen<{ tab: string; call: { name?: string; arguments?: Record<string, unknown> }; request: string }>('call', ({ payload: p }) => {
      const s = sessionOf(p.tab)
      let ok = false, text = 'This session is no longer open in Muntin.'
      const name = String(p.call.name), args = p.call.arguments ?? {}
      void (async () => {
        if (s) try { text = managerTools.includes(name) ? await runManagerTool(s, name, args) : cloudTools.includes(name) ? await runCloudTool(s, name, args) : runTool(store, s, name, args); ok = true } catch (e) { text = String(e) }
        await invoke('answer_call', { request: p.request, ok, text })
      })().catch(console.error)
    }),
    listen<{ tab: string; request: string }>('hook-closed', ({ payload: p }) => {
      const s = sessionOf(p.tab)
      if (s) { settle(s, p.request); if (!s.ask) store.markRead(s.id) }
    }),
    listen<{ tab: string; code: number }>('tab-exit', ({ payload: p }) => {
      const s = sessionOf(p.tab)
      if (!s) return dropTerminal(p.tab)
      const early = s.run === 'starting'
      if (early && p.code) { fail(s.id, 'Claude Code closed before the session started. The terminal shows why.'); s.blocked = undefined; giveBack(s); s.run = 'off'; s.awake = false; s.status = 'idle'; store.raw[s.id] = 'card'; ended[s.id] = p.tab; delete tabs[s.id]; return }
      delete tabs[s.id]
      dropTerminal(p.tab)
      Object.assign(s, { run: 'off', awake: false, mb: 0, status: 'idle', ask: undefined, asks: [], blocked: undefined })
      store.raw[s.id] = false
      // What Claude had already taken is in the transcript. The rest comes back.
      void read(s).then(() => { if (!tabs[s.id]) giveBack(s) })
    }),
  ])
  const info = invoke<{ osBuild: number; claudeVersion?: string; tested: string }>('app_info')
  const folder = (await invoke<string | null>('start_folder').catch(() => null)) ?? undefined
  const back = backFromUpdate()
  if (prefs.launch === 'choose' && !back) store.start = { folder }
  connectUpdates(() => cutOff(), () => unsaved().map((b) => ({ folder: b.folder, path: b.path })),
    () => store.sessions.filter((s) => tabs[s.id] && !s.fresh && !s.agent).map((s) => s.id))
  await refreshList().catch((e) => fail(undefined, e))
  await refreshLive().catch(() => {})
  const kept = await adopt(true).catch((e) => { fail(undefined, e); return 0 })
  if (kept && !folder) store.start = null
  connectCloud(invoke)
  // The layout from last time can hold Codex sessions, so it waits for their list, but not for long.
  const others = connectCodex().catch((e) => fail(undefined, e))
  if (prefs.codex && lastTime().some((id) => !store.get(id))) await Promise.race([others, pause(5000)])
  restore()
  store.ready = true
  for (const s of (back ?? []).map((id) => store.get(id))) if (s && !s.awake) void start(s)
  if (prefs.launch === 'last' && folder) store.openMany([blankIn(folder)], false)
  void info.then((i) => {
    about.version = i.claudeVersion ?? ''
    about.tested = i.tested
    about.build = i.osBuild
    about.missing = !i.claudeVersion
    void checkSignIn()
    if (about.missing) {
      const timer = setInterval(async () => {
        const v = (await invoke<{ claudeVersion?: string }>('app_info')).claudeVersion
        if (!v || !about.missing) return
        clearInterval(timer)
        about.version = v
        about.missing = false
        void checkSignIn()
      }, 3000)
    }
  })
  $effect.root(() => {
    $effect(() => {
      const tabs = store.allTabs().map((t) => ({ ...t, cells: t.cells.map((c) => (c?.kind === 'session' && unwritten(c.id) && !store.drafts[c.id]?.trim() ? null : c)) }))
      const fresh = store.sessions.filter((s) => unwritten(s.id) && store.drafts[s.id]?.trim()).map((s) => ({ id: s.id, folder: s.folder, agent: s.agent }))
      place = { tabs, fresh, tab: store.tab, drafts: Object.fromEntries(Object.entries(store.drafts).filter(([, d]) => d)), pasted: Object.fromEntries(Object.entries(store.pasted).filter(([id]) => store.drafts[id]?.includes('[Pasted text #'))) }
      clearTimeout(saving)
      saving = setTimeout(savePlace, 300)
    })
  })
  const every = (ms: number, job: () => Promise<unknown>) => { const run = () => void job().catch(console.error).finally(() => setTimeout(run, ms)); run() }
  // Sessions that Muntin runs are read even when hidden, so questions in them are noticed.
  every(500, () => {
    const now = watched(), ids = new Set(now.map((s) => s.id))
    return Promise.all([...new Set([...visible(), ...now, ...store.agents.filter((a) => a.recent && ids.has(a.parent!))])].map(read))
  })
  let woken = 0
  connectManager({
    create(folder, options) { const id = blankIn(folder); prefs.options[id] = options; savePrefs(); return id },
    send: (id, text) => both.send(id, text, []),
    stop: (id) => both.stop(id),
    load: (s) => (s.agent ? readCodex(s) : read(s)),
    rename(s, name) {
      if (s.agent) return both.rename(s.id, name)
      // Naming one that sleeps shouldn't start it. It gets the name when it runs.
      s.title = name
      prefs.names[s.id] = name; savePrefs(); handName(s)
    },
    async sleep(s) {
      if (s.agent) { both.sleep(s.id); return s.run === 'off' }
      return !!tabs[s.id] && free(s) && !later(s) && nap(s)
    },
    tell(s, text) {
      // It isn't running, such as after the computer was restarted. The report goes once it is.
      if (!tabs[s.id] && s.run === 'off' && !s.gone && Date.now() - woken > 600_000) { woken = Date.now(); void start(s) }
      if (!tabs[s.id] || s.run !== 'ready' || s.status !== 'idle' || s.ask || s.blocked || s.queued?.length || driving.has(s.id) || store.raw[s.id]) return false
      void type(s, text).catch((e) => fail(s.id, e))
      return true
    },
    folder: () => invoke('manager_folder'),
  })
  connectPhone({ load: (s) => (s.agent ? readCodex(s) : read(s)), earlier: (id) => both.earlier(id), invoke, channel: (on) => { const c = new Channel<any>(); c.onmessage = on; return c } })
  // Agents come and go only while something works.
  let turn = 0
  every(1500, async () => { if (turn++ % 6 === 0 || store.sessions.some((s) => tabs[s.id] && (s.status !== 'idle' || s.restart || prefs.names[s.id])) || store.agents.some((a) => a.status === 'running')) await refreshAgents() })
  every(5000, () => adopt(false))
  every(3000, async () => watchFiles())
  every(60_000, async () => forget())
  every(4000, refreshLive)
  every(10_000, refreshList)

  await getCurrentWindow().onCloseRequested(async (e) => {
    const files = unsaved().length
    if (files && !(await ask(`${files === 1 ? 'A file has' : `${files} files have`} unsaved changes. Closing Muntin discards them.`, { title: 'Close Muntin?', kind: 'warning', okLabel: 'Discard', cancelLabel: 'Keep open' }))) return e.preventDefault()
    const stop = prefs.closing === 'stop', n = cutOff(stop)
    if (n && !(await ask(`${n === 1 ? 'A session is' : `${n} sessions are`} still working. Closing Muntin stops ${n === 1 ? 'it' : 'them'}.`, { title: 'Close Muntin?', kind: 'warning', okLabel: 'Close', cancelLabel: 'Keep open' }))) return e.preventDefault()
    savePlace()
    await saveNow()
    if (stop) await invoke('stop_tabs').catch(() => {})
    await invoke('leave_tabs').catch(() => {})
  })
}
