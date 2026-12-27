/** Runs Codex sessions through its app-server: one process that all of them share. */
import { getVersion } from '@tauri-apps/api/app'
import { Channel, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { openUrl } from '@tauri-apps/plugin-opener'
import { access, changeBlocks, commandOf, filesOf, formContent, formQuestions, mcpError, modeOf, reason, textInput, toTurns, type CodexTurn } from './codexItems'
import { limitName } from './limits'
import { forgetLimits, named, reading } from './limits.svelte'
import { plain, saidIn } from './pastes'
import { codexChoices, prefs, savePrefs } from './settings.svelte'
import { store } from './store.svelte'
import type { LiveTurn } from './transcript'
import { base, type Ask, type Block, type Driver, type Session, type VerifyDraft } from './types'

type Json = Record<string, any>
/** The part of the driver that belongs to one session. */
export const perSession = ['send', 'sendNow', 'takeBack', 'answer', 'respond', 'nextMode', 'background', 'sleep', 'stop', 'signIn', 'openMenu', 'look', 'boxed', 'drive', 'choose', 'menuBack', 'closeMenu', 'showMenu', 'rewindTo', 'rewind', 'terminal', 'copy', 'earlier', 'command', 'rename', 'setOptions'] as const
type Base = { model?: string; effort?: string | null; approvalPolicy: unknown; sandboxPolicy: Json }
/** What is known of a conversation. `live`: the app-server has it open. */
type Held = { turns: CodexTurn[]; views: Map<string, LiveTurn[]>; live: boolean; turn?: string; base?: Base; forced: Set<string>; sent: string[]; held: string[]; read: number; opening?: Promise<void> }

const all = new Map<string, Held>()
const held = (id: string): Held => { let h = all.get(id); if (!h) { h = { turns: [], views: new Map(), live: false, forced: new Set(), sent: [], held: [], read: 0 }; all.set(id, h) } return h }
const fail = (id: string | undefined, e: unknown) => store.notify('failed', String(e instanceof Error ? e.message : e), id)

// Talking to the server

let n = 0, up: Promise<void> | null = null
const waiting = new Map<number, { ok: (r: any) => void; no: (e: string) => void }>()
const line = (m: Json) => invoke('codex_send', { line: JSON.stringify(m) })
function ask(method: string, params: Json = {}): Promise<any> {
  const id = ++n
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); line({ id, method, params }).catch((e) => { waiting.delete(id); no(String(e)) }) })
}
/** Starts the server when it isn't running, then asks. */
async function call(method: string, params: Json = {}): Promise<any> { await start(); return ask(method, params) }
function start() {
  return (up ??= (async () => {
    const onLine = new Channel<string>()
    onLine.onmessage = (l) => { try { hear(JSON.parse(l)) } catch (e) { console.error(e) } }
    await invoke('codex_start', { onLine })
    const r = await ask('initialize', { clientInfo: { name: 'muntin', title: 'Muntin', version: await getVersion() }, capabilities: { experimentalApi: true } })
    store.codex.version = /\/(\d[\w.-]*)/.exec(String(r.userAgent))?.[1] ?? ''
    await line({ method: 'initialized' })
  })().catch((e) => { up = null; throw e }))
}
function hear(m: Json) {
  if (m.method && m.id !== undefined) return request(m)
  if (m.method) return note(m.method, m.params ?? {})
  const w = waiting.get(m.id)
  waiting.delete(m.id)
  if (m.error) w?.no(String(m.error.message ?? 'Codex couldn’t do that.')); else w?.ok(m.result)
}
/** The process ended. Conversations are on disk, so the next message starts it again. */
function ended(why: string) {
  up = null
  if (store.codex.login && !store.codex.login.error) store.codex.login = failed('Codex closed.')
  for (const w of waiting.values()) w.no('Codex closed.')
  waiting.clear()
  requests.clear()
  for (const [id, h] of all) {
    const s = store.get(id), busy = !!s && (s.status !== 'idle' || h.sent.length > 0)
    h.live = false
    h.turn = undefined
    if (!s) continue
    if (busy) {
      const message = `Codex closed while it was working. ${why.replace(/\x1b\[[\d;]*m/g, '').slice(0, 200)}`.trim(), t = h.turns.at(-1)
      fail(id, message)
      if (t?.status === 'inProgress') { Object.assign(t, { status: 'failed', error: { message } }); h.views.delete(t.id); paint(s) }
    }
    giveBack(s, h)
    Object.assign(s, { run: 'off', awake: false, status: 'idle', ask: undefined, asks: [] })
  }
}

// Showing

const due = new Map<string, number>()
/** Words arrive in small pieces, so the screen follows a few times a second. */
function paint(s: Session, soon = false) {
  if (soon) { if (!due.has(s.id)) due.set(s.id, window.setTimeout(() => { due.delete(s.id); paint(s) }, 70)); return }
  clearTimeout(due.get(s.id)); due.delete(s.id)
  const h = held(s.id)
  s.turns = h.turns.flatMap((t) => { let v = h.views.get(t.id); if (!v) { v = toTurns(t, s.folder); h.views.set(t.id, v) } return v })
  s.files = filesOf(h.turns, s.folder)
}
function pending(s: Session) { const h = held(s.id); s.queued = [...h.sent, ...h.held]; s.waiting = h.held.length }
function giveBack(s: Session, h: Held) {
  const text = [...h.sent, ...h.held].join('\n')
  h.sent = []; h.held = []
  pending(s)
  if (text) store.drafts[s.id] = [text, store.drafts[s.id]].filter(Boolean).join('\n')
}
function load(s: Session, turns: CodexTurn[]) {
  const h = held(s.id)
  h.turns = turns
  h.views.clear()
  h.read = Date.now()
  s.loaded = true
  paint(s)
}
const byThread = (id: unknown) => { const s = store.sessions.find((x) => x.id === id); return s?.agent === 'codex' ? s : undefined }
const seconds = (n: unknown) => (typeof n === 'number' ? n * 1000 : 0)
function day(ms: number) {
  const min = Math.floor((Date.now() - ms) / 60_000), d = new Date(ms)
  if (min < 1) return 'now'
  if (min < 60) return `${min} min`
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}
const make = (id: string, folder: string, title: string): Session => ({ id, agent: 'codex', folder, title, when: 'now', modified: Date.now(), used: Date.now(), status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [], run: 'off', queued: [] })
const titleOf = (t: Json) => String(t.name || t.preview || 'Untitled').trim().split('\n')[0]!.slice(0, 200)

async function refresh() {
  const known = new Map(store.sessions.map((s) => [s.id, s]))
  let cursor: string | null = null
  for (let page = 0; page < 5; page++) {
    const r: Json = await call('thread/list', { limit: 100, sortKey: 'recency_at', cursor })
    for (const t of r.data as Json[]) {
      const used = seconds(t.recencyAt ?? t.updatedAt), s = known.get(t.id)
      if (!s) { if (!t.ephemeral && !t.parentThreadId) store.sessions.push({ ...make(t.id, t.cwd, titleOf(t)), modified: seconds(t.updatedAt), used, when: day(used), model: t.model ?? undefined }) }
      else { Object.assign(s, { modified: seconds(t.updatedAt), used: Math.max(used, s.status === 'idle' ? 0 : (s.used ?? 0)), title: s.named ?? titleOf(t) }); s.when = day(s.used!) }
    }
    cursor = r.nextCursor
    if (!cursor) break
  }
  store.sessions.sort((a, b) => (b.used ?? 0) - (a.used ?? 0))
}
/** Reads a conversation that isn't running here, and again when it has grown. */
export async function read(s: Session) {
  const h = held(s.id)
  if (s.fresh || h.live || h.opening || (h.read && (s.modified ?? 0) <= h.read)) return
  h.read = Date.now()
  try { const r = await call('thread/read', { threadId: s.id, includeTurns: true }); if (!h.live) load(s, r.thread.turns) }
  catch (e) { if (!s.turns.length) s.unreadable = true; s.loaded = true; console.error(e) }
}

function limits(r: Json | undefined) {
  const all = ([r?.primary, r?.secondary] as (Json | null)[]).filter((w) => typeof w?.usedPercent === 'number') as Json[]
  for (const w of all) {
    const minutes = w.windowDurationMins ?? 0
    reading({ key: `codex ${minutes}`, agent: 'codex', name: limitName(minutes), used: Math.round(w.usedPercent), reset: w.resetsAt ? w.resetsAt * 1000 : 0, length: minutes * 60_000 })
  }
  named('codex', all.map((w) => `codex ${w.windowDurationMins ?? 0}`))
}

// Running

function opened(s: Session, r: Json) {
  const h = held(s.id)
  h.live = true
  h.base = { model: r.model, effort: r.reasoningEffort, approvalPolicy: r.approvalPolicy, sandboxPolicy: r.sandbox }
  h.forced.clear()
  Object.assign(s, { run: 'ready', awake: true, model: r.model, effort: r.reasoningEffort ?? undefined })
  showMode(s)
}
/** What Codex may do now: the choice for this session, or what its own settings say. */
function showMode(s: Session) {
  const b = held(s.id).base, own = prefs.options[s.id]?.mode
  s.mode = own || (b ? modeOf(b.approvalPolicy, b.sandboxPolicy) : undefined)
}
/** Opens the conversation in the server. A new one gets its real id here. */
async function open(s: Session): Promise<void> {
  const h = held(s.id)
  if (h.live) return
  return (h.opening ??= (async () => {
    s.run = 'starting'
    try {
      if (s.fresh) {
        const worktree = prefs.options[s.id]?.worktree
        if (worktree) {
          s.folder = await invoke<string>('add_worktree', { folder: s.folder, name: s.title })
          // Made once. Another try after an error goes on in it.
          prefs.options[s.id] = { ...prefs.options[s.id], worktree: undefined }
          savePrefs()
        }
        const v = checks.get(s.id)
        const r = await call('thread/start', { cwd: s.folder, ...(v && { config: { ...(!v.claudeMd && { project_doc_max_bytes: 0 }), ...(!v.memory && { memories: { use_memories: false } }) } }) })
        checks.delete(s.id)
        rename(s, r.thread.id)
        opened(s, r)
        s.fresh = false
        s.loaded = true
        if (s.named) void ask('thread/name/set', { threadId: s.id, name: s.named }).catch(console.error)
      } else {
        const r = await call('thread/resume', { threadId: s.id })
        load(s, r.thread.turns)
        opened(s, r)
      }
    } catch (e) { s.run = 'off'; throw e } finally { h.opening = undefined }
  })())
}
function rename(s: Session, id: string) {
  const old = s.id, focus = document.activeElement?.id === `in-${old}`
  all.set(id, held(old))
  all.delete(old)
  store.moveId(old, id)
  if (focus) requestAnimationFrame(() => document.getElementById(`in-${id}`)?.focus())
}

/** Pictures travel as files. Their paths stand on lines of their own at the end. */
function input(text: string): Json[] {
  const isPicture = (l: string) => /[\\/]muntin-images[\\/][\w-]+\.(png|jpg|gif|webp)$/.test(l), rows = text.split('\n')
  const words = rows.filter((l) => !isPicture(l)).join('\n').trim()
  return [...(words ? [textInput(words)] : []), ...rows.filter(isPicture).map((path) => ({ type: 'localImage', path }))]
}
/** Only what was chosen for this session goes along. Back at “Default”, what Codex started with goes once more. */
function choices(s: Session): Json {
  const h = held(s.id), o = prefs.options[s.id] ?? {}, b = h.base, out: Json = {}
  const set = (key: string, own: Json | undefined, back: Json) => { if (own) { Object.assign(out, own); h.forced.add(key) } else if (h.forced.delete(key)) Object.assign(out, back) }
  set('model', o.model ? { model: o.model } : undefined, { model: b?.model })
  set('effort', o.effort ? { effort: o.effort } : undefined, { effort: b?.effort })
  const own = access[o.mode as keyof typeof access]
  // Its settings can say more about the same access, such as other folders it may write to.
  set('mode', own && { ...own, sandboxPolicy: b?.sandboxPolicy.type === own.sandboxPolicy.type ? b.sandboxPolicy : own.sandboxPolicy }, { approvalPolicy: b?.approvalPolicy, sandboxPolicy: b?.sandboxPolicy })
  return out
}
/** On Windows, Codex keeps commands inside the folder with a sandbox that has to be set up once. */
let checked = false
async function checkSandbox(s: Session) {
  if (checked || s.mode === 'full-access') return
  checked = true
  const r = await ask('windowsSandbox/readiness', {}).catch(() => null)
  if (r && r.status !== 'ready') store.notify('note', 'Codex’s Windows sandbox isn’t set up, so its commands and edits can be slow to start. To set it up, run “codex” in a terminal once and follow its steps.', s.id)
}
async function say(s: Session, text: string) {
  const h = held(s.id)
  // Someone may have signed in from a terminal since.
  if (store.codex.out && !/^!\s*\S/.test(text)) {
    await codexAccount.read().catch(console.error)
    // Codex looks at its files only after it answered from memory.
    if (store.codex.out) { await new Promise((r) => setTimeout(r, 700)); await codexAccount.read().catch(console.error) }
    if (store.codex.out) { h.sent.push(text); giveBack(s, h); store.say('Sign in to Codex first'); return }
    abilities()
  }
  h.sent.push(text)
  s.status = 'running'
  s.used = s.modified = Date.now()
  s.when = 'now'
  if (s.fresh && !s.named) s.title = plain(text).trim().split('\n')[0]!.slice(0, 200)
  pending(s)
  try {
    await open(s)
    pending(s)
    void checkSandbox(s)
    // `!` runs a command with the user's own rights, as in Codex itself.
    if (/^!\s*\S/.test(text)) await ask('thread/shellCommand', { threadId: s.id, command: text.replace(/^!\s*/, '') })
    else await ask('turn/start', { threadId: s.id, input: input(text), ...choices(s) })
  } catch (e) { giveBack(s, h); s.status = 'idle'; fail(s.id, e) }
}
/** Gives Codex more to go on while it works. */
async function steer(s: Session, texts: string[]) {
  const h = held(s.id)
  h.sent.push(...texts)
  pending(s)
  try { await ask('turn/steer', { threadId: s.id, expectedTurnId: h.turn, input: input(texts.join('\n\n')) }) }
  // It finished a moment before.
  catch { h.sent = h.sent.filter((t) => !texts.includes(t)); if (s.status === 'idle') void say(s, texts.join('\n\n')); else { h.held.unshift(...texts); pending(s) } }
}

// What Codex asks

const requests = new Map<string, { id: unknown; method: string; params: Json }>()
const reply = (id: unknown, result: Json) => void line({ id, result }).catch(console.error)
function request(m: Json) {
  const p = m.params ?? {}, s = byThread(p.threadId) ?? byThread(p.conversationId), key = `codex ${JSON.stringify(m.id)}`
  const blocks: Block[] = []
  let first = ''
  if (s) switch (m.method) {
    case 'item/commandExecution/requestApproval': {
      first = p.networkApprovalContext ? `Connect to ${p.networkApprovalContext.host}` : commandOf(p)
      blocks.push({ t: 'ask', command: first, reason: p.reason || `Runs in ${p.cwd ?? s.folder}` })
      break
    }
    case 'item/fileChange/requestApproval': {
      const item = held(s.id).turns.flatMap((t) => t.items).findLast((i) => i.id === p.itemId), shown = item ? changeBlocks({ ...item, status: '' }, s.folder) : []
      const names = shown.flatMap((b) => (b.t === 'diff' ? [b.file] : []))
      first = names.length === 1 ? `Edit ${names[0]}` : `Edit ${names.length || 'some'} files`
      blocks.push(...shown, { t: 'ask', command: first, reason: p.reason || `In ${p.grantRoot ?? s.folder}` })
      break
    }
    case 'item/permissions/requestApproval':
      first = 'Codex asks for more access'
      blocks.push({ t: 'ask', command: JSON.stringify(Object.fromEntries(Object.entries(p.permissions ?? {}).filter(([, v]) => v)), null, 2), reason: p.reason || `In ${s.folder}` })
      break
    case 'item/tool/requestUserInput':
      first = String(p.questions?.[0]?.question ?? 'Codex has a question for you')
      blocks.push({ t: 'question', questions: p.questions.map((q: Json) => ({ question: q.question, header: q.header, options: q.options ?? [] })) })
      break
    case 'mcpServer/elicitation/request': {
      const from = `Asked by the MCP server ${p.serverName}`, questions = p.mode === 'form' ? formQuestions(p.requestedSchema) : null
      first = String(p.message)
      if (p.mode === 'url') { if (webPage(p.url)) blocks.push({ t: 'ask', command: `${first}\n${p.url}`, reason: `${from}. Allow opens this page in your browser.`, noAlways: true }) }
      // A form without fields only asks for a yes, such as before a tool runs.
      else if (questions?.length) blocks.push({ t: 'p', text: `${from}: ${first}` }, { t: 'question', questions })
      else if (questions) blocks.push({ t: 'ask', command: first, reason: from, noAlways: true })
      break
    }
  }
  if (!s || !blocks.length) {
    if (m.method === 'mcpServer/elicitation/request') { reply(m.id, { action: 'decline', content: null, _meta: null }); store.notify('failed', `The MCP server ${p.serverName} asked for something that Muntin can’t show yet, so it was declined.`, s?.id); return }
    return void line({ id: m.id, error: { code: -32601, message: 'Muntin doesn’t support this request.' } }).catch(console.error)
  }
  requests.set(key, { id: m.id, method: m.method, params: p })
  const a: Ask = { request: key, blocks }
  if (s.ask) s.asks = [...(s.asks ?? []), a]
  else Object.assign(s, { ask: a, askedAt: Date.now(), status: 'waiting' })
  store.notify('needs', first.split('\n')[0]!, s.id, false, key)
}
function settle(s: Session, key: string) {
  requests.delete(key)
  if (s.ask?.request !== key) { s.asks = s.asks?.filter((a) => a.request !== key); return }
  s.ask = s.asks?.shift()
  s.askedAt = Date.now()
  if (!s.ask) { s.status = held(s.id).turn ? 'running' : 'idle'; store.markRead(s.id) }
}

// What Codex reports

function note(method: string, p: Json) {
  if (method === 'account/rateLimits/updated') return limits(p.rateLimits)
  if (method === 'account/updated') return void codexAccount.read().then(() => store.codex.out || abilities()).catch(console.error)
  if (method === 'account/login/completed') {
    // One that was given up ends too.
    if (p.loginId && p.loginId !== store.codex.login?.id) return
    if (!p.success) { store.codex.login = failed(String(p.error ?? 'It didn’t work.')); return }
    Object.assign(store.codex, { login: null, expired: false })
    store.notify('note', 'Signed in to Codex.')
    return void codexAccount.read().catch(console.error)
  }
  if (method === 'skills/changed') return store.forgetSkills()
  if (method === 'mcpServer/oauthLogin/completed') {
    if (p.success) store.notify('note', `Signed in to the MCP server ${p.name}.`)
    else store.notify('failed', `Signing in to the MCP server ${p.name} didn’t work. ${p.error ?? ''}`.trim())
  }
  if (/^mcpServer\/(oauthLogin|startupStatus)/.test(method)) { for (const f of codexMcp.changed) f(); return }
  const s = byThread(p.threadId)
  if (!s) return
  const h = held(s.id)
  const turn = (id: string): CodexTurn => { let t = h.turns.findLast((x) => x.id === id); if (!t) { t = { id, status: 'inProgress', items: [], startedAt: Date.now() / 1000 }; h.turns.push(t) } return t }
  const put = (item: Json) => {
    const t = turn(p.turnId), i = t.items.findIndex((x) => x.id === item.id)
    if (i < 0) t.items.push(item); else t.items[i] = item
    h.views.delete(t.id)
  }
  switch (method) {
    case 'turn/started':
      Object.assign(turn(p.turn.id), { startedAt: p.turn.startedAt ?? Date.now() / 1000 })
      h.turn = p.turn.id
      if (!s.ask) s.status = 'running'
      break
    case 'item/started': case 'item/completed':
      put(p.item)
      if (p.item.type === 'userMessage' && method === 'item/started' && h.sent.length) { h.sent.shift(); pending(s) }
      paint(s, p.item.type !== 'userMessage')
      break
    case 'item/agentMessage/delta': case 'item/plan/delta': {
      const t = turn(p.turnId), i = t.items.findIndex((x) => x.id === p.itemId)
      if (i < 0) t.items.push({ type: method === 'item/plan/delta' ? 'plan' : 'agentMessage', id: p.itemId, text: p.delta })
      else t.items[i] = { ...t.items[i], text: (t.items[i]!.text ?? '') + p.delta }
      h.views.delete(t.id)
      paint(s, true)
      break
    }
    case 'turn/completed': {
      const t = turn(p.turn.id)
      Object.assign(t, { status: p.turn.status, error: p.turn.error, completedAt: p.turn.completedAt ?? Date.now() / 1000 })
      h.views.delete(t.id)
      h.turn = undefined
      h.read = Date.now()
      h.sent = []
      for (const a of [s.ask, ...(s.asks ?? [])]) if (a) requests.delete(a.request)
      Object.assign(s, { ask: undefined, asks: [], status: 'idle', used: Date.now(), modified: Date.now() })
      paint(s)
      const words = String(t.items.findLast((i) => i.type === 'agentMessage')?.text ?? '').replaceAll(/[*`#]/g, '').trim().slice(0, 240)
      if (p.turn.error?.codexErrorInfo === 'unauthorized') store.codex.expired = true
      else if (p.turn.status === 'completed') store.codex.expired = false
      if (p.turn.status === 'failed') store.notify(/LimitExceeded$/.test(String(p.turn.error?.codexErrorInfo)) ? 'limit' : 'failed', reason(p.turn.error).slice(0, 240), s.id)
      else if (p.turn.status === 'completed') store.notify('reply', words, s.id)
      // What waited goes out now. After a stop or an error it goes back to be looked at.
      if (h.held.length && p.turn.status === 'completed') { const next = h.held.join('\n\n'); h.held = []; void say(s, next) } else giveBack(s, h)
      break
    }
    case 'thread/tokenUsage/updated': { const u = p.tokenUsage; if (u.modelContextWindow) s.context = Math.min(100, Math.round((u.last.totalTokens / u.modelContextWindow) * 100)); break }
    case 'thread/settings/updated': Object.assign(s, { model: p.threadSettings.model, effort: p.threadSettings.effort ?? undefined }); break
    case 'thread/name/updated': if (p.threadName) s.title = s.named = p.threadName; break
    case 'thread/closed': h.live = false; Object.assign(s, { run: 'off', awake: false }); break
    case 'serverRequest/resolved': settle(s, `codex ${JSON.stringify(p.requestId)}`); break
  }
}

// What the window asks

const RESTORE = 'Restore conversation'
/** The turn of Codex that a message belongs to. One turn can hold several messages. */
const turnWith = (id: string, message: string) => held(id).turns.find((t) => t.items.some((i) => i.id === message))
const none = () => { throw 'Codex has no menu for this.' }
export const codex: Pick<Driver, (typeof perSession)[number]> = {
  async send(id, text, images, now) {
    const s = store.get(id)
    if (!s || s.ask) return
    try {
      const paths = await Promise.all(images.map(async (src) => invoke<string>('save_image', await (await fetch(src)).arrayBuffer())))
      const full = [text, ...paths].filter(Boolean).join('\n'), h = held(id)
      if (/^\/(compact|clear|new|review|branch|rename \S.*)$/.test(full)) return codex.command(id, full)
      if (s.status === 'idle') return await say(s, full)
      if (now && h.turn) return await steer(s, [full])
      h.held.push(full)
      pending(s)
    } catch (e) { fail(id, e) }
  },
  sendNow(id) { const s = store.get(id), h = held(id); if (s && h.turn && h.held.length && !s.ask) void steer(s, h.held.splice(0)) },
  takeBack(id) {
    const s = store.get(id), h = held(id)
    if (!s || !h.held.length) return
    store.drafts[id] = [...h.held, store.drafts[id]].filter(Boolean).join('\n')
    h.held = []
    pending(s)
  },
  answer(id, answer) {
    const s = store.get(id), r = requests.get(s?.ask?.request ?? '')
    if (!s?.ask || !r) return
    const yes = answer !== 'denied', always = answer === 'always'
    if (r.method === 'item/permissions/requestApproval') reply(r.id, { permissions: yes ? Object.fromEntries(Object.entries(r.params.permissions ?? {}).filter(([, v]) => v)) : {}, scope: always ? 'session' : 'turn' })
    else if (r.method === 'mcpServer/elicitation/request') { if (yes && r.params.mode === 'url') void openUrl(r.params.url); reply(r.id, { action: yes ? 'accept' : 'decline', content: yes && r.params.mode === 'form' ? {} : null, _meta: null }) }
    else reply(r.id, { decision: yes ? (always ? 'acceptForSession' : 'accept') : 'decline' })
    settle(s, s.ask.request)
  },
  respond(id, answer) {
    const s = store.get(id), r = requests.get(s?.ask?.request ?? '')
    if (!s?.ask || !r) return
    const given = 'answers' in answer ? answer.answers : {}
    if (r.method === 'mcpServer/elicitation/request') {
      try { reply(r.id, 'answers' in answer ? { action: 'accept', content: formContent(r.params.requestedSchema, given), _meta: null } : { action: 'decline', content: null, _meta: null }) } catch (e) { return fail(id, e) }
      return settle(s, s.ask.request)
    }
    reply(r.id, { answers: Object.fromEntries((r.params.questions as Json[]).flatMap((q) => (given[q.question] ? [[q.id, { answers: [given[q.question]] }]] : []))) })
    settle(s, s.ask.request)
  },
  /** Full access is left out here: one key too many shouldn't give it. */
  nextMode(id) { const s = store.get(id); if (s) store.setOptions(id, { mode: s.mode === 'auto' || s.mode === 'no-edits' ? 'read-only' : 'auto' }) },
  background() {},
  sleep(id) {
    const s = store.get(id), h = held(id)
    if (!s || !h.live || s.status !== 'idle') return
    h.live = false
    Object.assign(s, { run: 'off', awake: false })
    void ask('thread/unsubscribe', { threadId: id }).catch(console.error)
  },
  stop(id) { const h = held(id); if (h.turn) void ask('turn/interrupt', { threadId: id, turnId: h.turn }).catch((e) => fail(id, e)) },
  signIn: () => void codexAccount.signIn(),
  terminal: (id) => store.notify('note', 'Codex sessions have no terminal view. Everything they do is shown here.', id),
  openMenu: async () => none(), look: () => null, boxed: () => true, drive: async () => none(), choose: async () => none(), menuBack: async () => null, closeMenu: async () => {}, showMenu() {},
  async rewindTo(id, message) {
    if (!turnWith(id, message)) throw 'Codex keeps no point to go back to for this message.'
    return { kind: 'options', art: [], title: 'Rewind', fields: [], at: 0, notes: ['The code will be unchanged. Codex restores only the conversation.'], options: [RESTORE] }
  },
  async rewind(id, message) {
    const s = store.get(id)!, text = saidIn(s.turns.find((t) => t.id === message))
    const at = held(id).turns.findIndex((t) => t.items.some((i) => i.id === message))
    await open(s)
    // Opening reads the conversation again, so the place counts, not the object.
    const h = held(id), t = h.turns[at]
    if (!t) throw 'This message is no longer in the conversation.'
    await ask('thread/revert', { threadId: id, beforeTurnId: t.id })
    load(s, h.turns.slice(0, at))
    store.drafts[id] = [text, store.drafts[id]].filter(Boolean).join('\n')
  },
  async copy(id) {
    const s = store.get(id)
    if (!s) return
    try {
      const r = await call('thread/fork', { threadId: id })
      store.sessions.unshift(make(r.thread.id, s.folder, `Copy of ${s.title}`))
      const c = store.get(r.thread.id)!
      c.named = c.title
      load(c, r.thread.turns)
      opened(c, r)
      store.show(c.id, 'split')
      void ask('thread/name/set', { threadId: c.id, name: c.title }).catch(console.error)
    } catch (e) { fail(id, e) }
  },
  earlier: async () => {},
  async rename(id, name) {
    const s = store.get(id)
    if (!s) return
    s.title = s.named = name
    try { await open(s); await ask('thread/name/set', { threadId: s.id, name }) } catch (e) { fail(id, e) }
  },
  async command(id, text) {
    const s = store.get(id)
    if (!s || s.status !== 'idle') return
    try {
      if (/^\/(clear|new)$/.test(text)) { const to = store.driver!.create(s.folder, true, undefined, 'codex'); store.show(to, 'replace'); return }
      if (text.startsWith('/rename ')) return void codex.rename(id, text.slice(8).trim())
      if (text === '/branch') return void codex.copy(id)
      if (s.fresh) return
      s.status = 'running'
      await open(s)
      if (text === '/compact') await ask('thread/compact/start', { threadId: s.id })
      else if (text === '/review') await ask('review/start', { threadId: s.id, target: { type: 'uncommittedChanges' } })
      else s.status = 'idle'
    } catch (e) { s.status = 'idle'; fail(id, e) }
  },
  setOptions(id) { const s = store.get(id); if (s) showMode(s) },
}

/** What a verification may load. The program is told when the conversation starts. */
const checks = new Map<string, VerifyDraft>()
export function verifyCodex(id: string, v: VerifyDraft) {
  checks.set(id, v)
  void say(store.get(id)!, `${v.instruction}\n\n${v.excerpt}`)
}

/** A new session that exists only here until its first message. */
export function blankCodex(folder: string, id: string = crypto.randomUUID()): string {
  const s = { ...make(id, folder, 'New session'), fresh: true }
  store.sessions.unshift(s)
  return s.id
}
/** How many sessions are at work, for the question before closing. */
export const working = () => [...all].filter(([id, h]) => h.live && store.get(id)?.status !== 'idle').length

export async function connectCodex(): Promise<void> {
  if (!prefs.codex || !(await invoke<boolean>('codex_found'))) return
  store.codex.on = true
  await listen<string>('codex-exit', ({ payload }) => ended(payload))
  try { await start() } catch (e) { fail(undefined, `Codex didn’t start. ${e}`); return }
  await codexAccount.read().catch(console.error)
  abilities()
  await refresh().catch((e) => fail(undefined, e))
  const every = (ms: number, job: () => Promise<unknown>) => { const run = () => void job().catch(console.error).finally(() => setTimeout(run, ms)); setTimeout(run, ms) }
  every(12_000, async () => { if (up) { await refresh(); if (store.codex.out) { await codexAccount.read(); if (!store.codex.out) abilities() } } })
  every(400, async () => { for (const c of [...store.shown, store.peek?.cell]) { const s = c?.kind === 'session' ? store.get(c.id) : undefined; if (s?.agent === 'codex') await read(s) } })
}
/** What the account can use, and its limits. */
function abilities() {
  void ask('model/list', {}).then((r) => {
    codexChoices.model = [['', 'Default'], ...r.data.filter((m: Json) => !m.hidden).map((m: Json) => [m.model, m.displayName])]
    const efforts = [...new Set<string>(r.data.flatMap((m: Json) => m.supportedReasoningEfforts.map((e: Json) => e.reasoningEffort)))]
    codexChoices.effort = [['', 'Default'], ...efforts.map((e): [string, string] => [e, e === 'xhigh' ? 'Extra high' : e[0]!.toUpperCase() + e.slice(1)])]
  }).catch(console.error)
  if (!store.codex.out) void ask('account/rateLimits/read').then((r) => limits(r.rateLimits)).catch(() => {}) // An API key has none.
}

// Signing in

const failed = (why: string) => ({ id: '', url: '', code: '', error: why.replace(/^Login server error: /, '').replace(/([^.!?])$/, '$1.'), starting: false, instead: false })
/** The browser comes back to a fixed port, which Windows can have set aside for something else, such as WSL. */
const noPort = (e: unknown) => /failed to start login server|os error 100(13|48)|address (is )?already in use/i.test(String(e))
/** The page belongs to OpenAI, so nothing else is opened. */
const theirs = (url: unknown) => /^https:\/\/([\w-]+\.)*(openai|chatgpt)\.com(\/|$)/i.test(String(url))
let attempt = 0
/** Codex makes the sign-in page, waits for the browser and keeps the account. Muntin never sees a password or a token. */
export const codexAccount = {
  async read() {
    const r = await ask('account/read'), a = r.account
    store.codex.account = a && { kind: a.type, who: a.email ?? '', plan: a.planType && a.planType !== 'unknown' ? String(a.planType) : '' }
    store.codex.out = !a && !!r.requiresOpenaiAuth
    if (!store.codex.out && !store.codex.expired && store.codex.login?.error) store.codex.login = null
  },
  /** `code`: type a code on the page instead, for when the browser can't reach back to this computer. */
  async signIn(code = false) {
    const mine = ++attempt, before = store.codex.login?.id
    store.codex.login = { id: '', url: '', code: '', error: '', starting: true, instead: false }
    try {
      if (before) await ask('account/login/cancel', { loginId: before }).catch(() => {})
      const page = (byCode: boolean) => call('account/login/start', { type: byCode ? 'chatgptDeviceCode' : 'chatgpt' })
      let instead = false
      const r = await page(code).catch((e) => { if (code || !noPort(e) || mine !== attempt) throw e; instead = true; return page(true) })
      const url = r.authUrl ?? r.verificationUrl
      if (mine !== attempt) { void ask('account/login/cancel', { loginId: r.loginId }).catch(() => {}); return }
      if (!theirs(url)) { void ask('account/login/cancel', { loginId: r.loginId }).catch(() => {}); throw 'Codex gave a page that isn’t OpenAI’s, so it wasn’t opened.' }
      store.codex.login = { id: r.loginId, url, code: r.userCode ?? '', error: '', starting: false, instead }
      await codexAccount.open()
    } catch (e) { if (mine === attempt) store.codex.login = failed(String(e)) }
  },
  open: async () => { const url = store.codex.login?.url; if (theirs(url)) await openUrl(url!) },
  cancel() {
    const id = store.codex.login?.id
    attempt++
    store.codex.login = null
    if (id) void ask('account/login/cancel', { loginId: id }).catch(console.error)
  },
  async signOut() { await call('account/logout'); forgetLimits('codex'); await codexAccount.read() },
}

// Skills and MCP servers

const webPage = (url: unknown) => /^https?:\/\//i.test(String(url))
export type Skill = { name: string; does: string; path: string; on: boolean; from: string }
export const codexSkills = {
  async list(folder: string, fresh = false): Promise<{ skills: Skill[]; errors: string[] }> {
    const d = (await call('skills/list', { cwds: [folder], forceReload: fresh })).data[0] ?? { skills: [], errors: [] }
    const from = { repo: 'This project', user: 'Yours', system: 'From Codex', admin: 'From your organization' } as Record<string, string>
    return {
      skills: d.skills.map((x: Json) => ({ name: x.name, does: x.interface?.shortDescription || x.shortDescription || x.description, path: x.path, on: x.enabled, from: x.pluginId ? 'From plugins' : (from[x.scope] ?? x.scope) })),
      errors: d.errors.map((e: Json) => `${base(String(e.path))}: ${e.message}`),
    }
  },
  /** Codex keeps this in its own settings, for every session. */
  async turn(path: string, on: boolean) { await call('skills/config/write', { path, enabled: on }); store.forgetSkills() },
}
export const addedToCodex = async (folder: string) => (await codexSkills.list(folder)).skills.filter((x) => x.on).map((x) => ({ name: `$${x.name}`, does: x.does }))

/** `own`: set in the user's own settings file, so it can be turned on and off there. */
export type McpServer = { name: string; state: 'Failed' | 'Needs sign-in' | 'Connecting' | 'Connected' | 'Starts when needed' | 'Off'; tools: { name: string; does: string }[]; error: string; own: boolean; signIn: boolean }
export const codexMcp = {
  /** Called when a server connects, fails or is signed in to. */
  changed: new Set<() => void>(),
  async list(id: string): Promise<McpServer[]> {
    const s = store.get(id), all: Json[] = []
    let cursor: string | null = null
    const config = call('config/read', { includeLayers: true, cwd: s?.folder })
    for (let page = 0; page < 10; page++) {
      const r: Json = await call('mcpServerStatus/list', { detail: 'toolsAndAuthOnly', cursor, ...(held(id).live && { threadId: id }) })
      all.push(...r.data)
      cursor = r.nextCursor
      if (!cursor) break
    }
    const c: Json = await config, own: Json = (c.layers ?? []).find((l: Json) => l.name.type === 'user' && !l.name.profile)?.config.mcp_servers ?? {}
    return all.map((x) => {
      const off = x.runtimeStatus === 'disabled' || (!x.runtimeStatus && c.config.mcp_servers?.[x.name]?.enabled === false), signIn = x.runtimeStatus === 'authenticationRequired' || x.authStatus === 'notLoggedIn'
      return {
        name: x.name, own: x.name in own, signIn: signIn && !off,
        state: off ? 'Off' : signIn ? 'Needs sign-in' : x.runtimeStatus === 'failed' || x.runtimeStatus === 'cancelled' || (!x.runtimeStatus && x.toolsError) ? 'Failed' : x.runtimeStatus === 'starting' ? 'Connecting' : x.runtimeStatus === 'notStarted' ? 'Starts when needed' : 'Connected',
        tools: Object.values<Json>(x.tools ?? {}).map((t) => ({ name: String(t.name), does: String(t.description ?? '') })), error: x.toolsError ? mcpError(x.toolsError) : '',
      } satisfies McpServer
    })
  },
  async turn(name: string, on: boolean) { await call('config/value/write', { keyPath: `mcp_servers.${name}.enabled`, value: on, mergeStrategy: 'replace' }); await codexMcp.reconnect() },
  reconnect: () => call('config/mcpServer/reload'),
  async signIn(id: string, name: string) {
    const r = await call('mcpServer/oauth/login', { name, ...(held(id).live && { threadId: id }) })
    if (!webPage(r.authorizationUrl)) throw 'Codex gave no page to sign in on.'
    await openUrl(r.authorizationUrl)
  },
}

/** Codex's own settings file, for the settings window. */
export const codexConfig = { read: async () => (await call('config/read', {})).config as Json, write: (keyPath: string, value: string | null) => call('config/value/write', { keyPath, value, mergeStrategy: 'replace' }) }
