/** Keeps the cloud sessions, shows them as agents of the session that started them, and carries out Claude's tools for them. */
import { cloudTools, report, silent, stateWord, turnsOf, whatGoes, type Cloud, type CloudState, type Code } from './cloud'
import { prefs } from './settings.svelte'
import { store } from './store.svelte'
import type { Ask, Session } from './types'

type Invoke = <T>(name: string, args?: Record<string, unknown>) => Promise<T>
const KEY = 'muntin.cloud', START = 'mcp__muntin__start_cloud_session'
let invoke: Invoke
function load(): Cloud[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
let all = load()
// Another window may have added some since.
const change = (f: (list: Cloud[]) => Cloud[]) => { all = f(load()).sort((a, b) => b.heard - a.heard).slice(0, 80); localStorage.setItem(KEY, JSON.stringify(all)); show() }
const put = (c: Cloud) => change((list) => [c, ...list.filter((x) => x.id !== c.id)])

/** Brings the list of agents up to date. Cloud sessions are nowhere else, so lists of sessions stay free of them. */
export function show(blank = make) {
  const now = Date.now()
  for (const c of all) {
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
  const c = load().find((x) => x.id === args.session && (x.parent === s.id || x.folder === s.folder))
  if (!c) throw 'This session started no cloud session with that id.'
  if (name === 'message_cloud_session') {
    const text = str(args.text, 16_000)
    if (!text) throw 'Give the message.'
    await invoke('cloud_send', { folder: s.folder, id: c.id, text })
    put({ ...c, state: 'working', heard: Date.now(), log: [...c.log, { who: 'user' as const, text, at: Date.now() }].slice(-60) })
    return 'Sent. It answers there, so read it later.'
  }
  const state = args.state as CloudState
  if (!['working', 'done', 'failed'].includes(state)) throw 'The state is working, done or failed.'
  put(report(c, state, str(args.summary, 6000), now))
  return 'The user sees it.'
}
export function connectCloud(how: Invoke) { invoke = how; show() }
