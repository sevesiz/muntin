/** Keeps the cloud sessions and shows them: your own among your sessions, the others as agents of the session that started them. Carries out Claude's tools for them. */
import { cloudTools, kept, ownWord, report, reports, silent, stateWord, turnsOf, whatGoes, type Cloud, type CloudState, type Code } from './cloud'
import { plain } from './pastes'
import { prefs } from './settings.svelte'
import { store } from './store.svelte'
import { when } from './system'
import type { Ask, Session } from './types'

type Invoke = <T>(name: string, args?: Record<string, unknown>) => Promise<T>
const KEY = 'muntin.cloud', START = 'mcp__muntin__start_cloud_session'
let invoke: Invoke
function load(): Cloud[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
let all = load()
// Another window may have added some since.
const change = (f: (list: Cloud[]) => Cloud[]) => { all = kept(f(load())); localStorage.setItem(KEY, JSON.stringify(all)); show() }
const put = (c: Cloud) => change((list) => [c, ...list.filter((x) => x.id !== c.id)])

/** A session in the cloud that you opened, or made your own. */
export const own = (s: Session) => !!s.cloud && !s.parent
/** A new session whose first message opens it in the cloud. */
export const goesUp = (s: Session) => s.where === 'cloud' && mayGoUp(s)
export const mayGoUp = (s: Session) => !!s.fresh && !s.awake && !s.agent && !s.source && s.id !== prefs.manager && !s.turns.length

/** Brings the lists up to date. What sessions started is only among their agents, so the list of sessions stays free of it. */
export function show(blank = make) {
  const now = Date.now(), mine = new Set(all.filter((c) => !c.parent).map((c) => c.id))
  for (const s of store.sessions.filter((s) => own(s) && !mine.has(s.id))) leave(s.id)
  if (store.agents.some((a) => a.cloud && mine.has(a.id))) store.agents = store.agents.filter((a) => !a.cloud || !mine.has(a.id))
  for (const c of all) {
    if (!c.parent) {
      let s = store.sessions.find((x) => x.id === c.id)
      if (!s) { store.sessions.unshift(blank(c)); s = store.sessions[0]! }
      if (!s.cloud || s.modified !== c.heard) Object.assign(s, { turns: turnsOf(c), modified: c.heard, used: c.heard })
      const word = ownWord(c, now)
      if (s.cloud?.word !== word) s.cloud = { url: c.url, word }
      Object.assign(s, { title: c.title, folder: c.folder, model: c.model, when: when(c.heard), fresh: false, where: undefined, loaded: true })
      continue
    }
    if (!store.sessions.some((s) => s.id === c.parent)) continue
    let a = store.agents.find((x) => x.id === c.id)
    if (!a) { store.agents.push(blank(c)); a = store.agents.at(-1)! }
    const on = c.state === 'working' && !silent(c, now), word = stateWord(c, now)
    if (a.modified !== c.heard) { a.turns = turnsOf(c); a.modified = c.heard }
    if (a.cloud?.word !== word) a.cloud = { url: c.url, word }
    a.status = on ? 'running' : 'idle'
    a.recent = on || now - c.heard < 600_000
  }
}
/** Takes one off the screen and out of the list. */
function leave(id: string) {
  if (store.peek?.cell.kind === 'session' && store.peek.cell.id === id) store.peek = null
  store.gather([id])
  store.sessions = store.sessions.filter((s) => s.id !== id)
}
const find = (id: string) => { const c = load().find((x) => x.id === id); if (!c) throw 'Muntin no longer knows this cloud session.'; return c }
/** What the user reads before the first message of a new session goes there, or before one comes here. */
export const lookAt = (folder: string) => invoke<Code | null>('cloud_code', { folder })
/** Opens the user's own. Its pane goes on under the id that it gets there. */
export async function startOwn(s: Session, text: string) {
  const at = Date.now(), was = s.id, model = prefs.options[was]?.model
  const o = await invoke<{ id: string; url: string }>('cloud_start', { folder: s.folder, task: plain(text), model: model ?? null })
  s.view ??= was
  store.moveId(was, o.id)
  put({ ...o, folder: s.folder, title: plain(text).trim().split('\n')[0]!.slice(0, 80), model, state: 'working', at, heard: Date.now(), log: [{ who: 'user', text, at }] })
}
async function say(id: string, folder: string, text: string) {
  await invoke('cloud_send', { folder, id, text: plain(text) })
  const c = find(id), at = Date.now()
  put({ ...c, state: 'working', heard: at, log: [...c.log, { who: 'user' as const, text, at }].slice(-60) })
}
export const sendOwn = (s: Session, text: string) => say(s.id, s.folder, text)
export const renameOwn = (id: string, name: string) => put({ ...find(id), title: name })
/** From now on it is among the user's sessions, and they write to it themselves. */
export function makeOwn(id: string) {
  const c = find(id)
  put({ ...c, parent: undefined, from: c.parent })
  store.peek = null
  store.show(id)
}
/** Only Muntin forgets it. On claude.ai it stays. */
export const forgetOwn = (id: string) => change((list) => list.filter((c) => c.id !== id))
const make = (c: Cloud): Session => ({ id: c.id, folder: c.folder, title: c.title, parent: c.parent, kind: 'In the cloud', model: c.model, when: '', status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [], loaded: true, cloud: { url: c.url, word: '' } })
addEventListener('storage', (e) => { if (e.key === KEY) { all = load(); show() } })

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const mayAlways = (folder: string) => prefs.cloudFolders.some((f) => same(f, folder))
/** Tasks that the user allowed, each for one start. */
const granted: { session: string; task: string }[] = []
const grant = (s: Session, a: Ask) => void granted.push({ session: s.id, task: String(a.input?.task ?? '') })

/** For a request to start one: whether it needs no question. While cloud sessions are off, the tool itself says so. */
export function goesAhead(s: Session, tool: unknown, a: Ask): boolean {
  if (tool !== START) return false
  a.cloud = true
  if (!prefs.cloud) return true
  if (!mayAlways(s.folder)) return false
  grant(s, a)
  return true
}
export function answered(s: Session, a: Ask, answer: 'once' | 'always' | 'denied') {
  if (answer === 'denied') return
  if (answer === 'always' && !mayAlways(s.folder)) prefs.cloudFolders = [...prefs.cloudFolders, s.folder]
  grant(s, a)
}
/** What the user reads before a yes. The part about the code follows when Git has answered. */
export function askText(tool: string, input: Record<string, unknown>): { line: string; command: string; reason: string } | undefined {
  if (tool !== START) return
  return { line: `Send “${input.title}” to Claude’s cloud`, command: `Send to Claude’s cloud: ${input.title}\n\n${input.task}`, reason: 'Looking at what would be sent' }
}
export async function explain(s: Session, request: string) {
  const code = await invoke<Code | null>('cloud_code', { folder: s.folder }).catch(() => null)
  const a = [s.ask, ...(s.asks ?? [])].find((x) => x?.request === request)
  for (const b of a?.blocks ?? []) if (b.t === 'ask') b.reason = whatGoes(code, s.folder)
}

export { cloudTools }
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** Starts that are under way. They count too. */
let opening = 0
export async function runCloudTool(s: Session, name: string, args: Record<string, unknown>): Promise<string> {
  const now = Date.now()
  if (name === 'start_cloud_session') {
    if (!prefs.cloud) throw 'Cloud sessions are off. The user can turn them on in Muntin’s Settings > Cloud. Don’t start one in another way; do the work here or ask.'
    const task = str(args.task, 16_000), title = str(args.title, 80) || task.split('\n')[0]!.slice(0, 80)
    if (!task) throw 'Give the task.'
    const at = granted.findIndex((g) => g.session === s.id && g.task === String(args.task))
    if (at < 0) throw 'The user has to allow this in Muntin first, and wasn’t asked. Tell them.'
    granted.splice(at, 1)
    if (all.filter((c) => c.state === 'working' && !silent(c, now)).length + opening >= prefs.cloudMost) throw `The user lets ${prefs.cloudMost} cloud ${prefs.cloudMost === 1 ? 'session' : 'sessions'} work at once, and that many do. Wait until one is done, and report it.`
    opening++
    try {
      const o = await invoke<{ id: string; url: string }>('cloud_start', { folder: s.folder, task, model: args.model ?? null })
      put({ ...o, parent: s.id, folder: s.folder, title, model: str(args.model, 20) || undefined, state: 'working', at: now, heard: Date.now(), log: [{ who: 'user', text: task, at: now }] })
      return `Started. Its id is ${o.id}, and the user can open it at ${o.url}. Nothing tells you when it finishes: read it later, and report what you read with report_cloud_session.`
    } finally { opening-- }
  }
  const c = load().find((x) => x.id === args.session && reports(x, s))
  if (!c) throw 'This session started no cloud session with that id.'
  if (name === 'message_cloud_session') {
    const text = str(args.text, 16_000)
    if (!text) throw 'Give the message.'
    if (!c.parent) throw 'This cloud session is the user’s own, and only they write to it. You can still report on it.'
    await say(c.id, s.folder, text)
    return 'Sent. It answers there, so read it later.'
  }
  const state = args.state as CloudState
  if (!['working', 'done', 'failed'].includes(state)) throw 'The state is working, done or failed.'
  put(report(c, state, str(args.summary, 6000), now))
  return 'The user sees it.'
}
export function connectCloud(how: Invoke) { invoke = how; show() }
