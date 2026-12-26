/** The manager session: one conversation that passes work on to the others and says what came of it. */
import { gist } from './activity'
import { call } from './files.svelte'
import { findMoved, isFolder, moveFolder } from './folders.svelte'
import { compose, notSaid, report, tail, userSaid, type Work } from './manager'
import { prefs, savePrefs } from './settings.svelte'
import { store } from './store.svelte'
import { source, type Options, type Session } from './types'

/** What the window can do with sessions. Set when it is connected to Claude Code. */
export type Hands = {
  create(folder: string, options: Options): string
  send(id: string, text: string): void
  stop(id: string): void
  /** Reads a conversation that isn't on screen. */
  load(s: Session): Promise<void>
  /** Types a report. False when the session can't take one now. */
  tell(s: Session, text: string): boolean
  folder(): Promise<string>
}
let hands: Hands | undefined

export const isManager = (id: string) => !!id && prefs.manager === id
/** Gives the role to a session, or takes it away. Sessions change over once they are idle. */
export function setManager(id: string) {
  const was = prefs.manager
  if (was === id) return
  prefs.manager = id
  savePrefs()
  for (const x of [was, id]) if (x && store.get(x)) store.driver?.setOptions(x, prefs.options[x] ?? {})
}
/** A fresh manager knows only the list of sessions and work, not the opinions of the one before. */
export async function newManager() {
  try {
    const folder = hands ? await hands.folder() : '~/Documents/Muntin/Manager'
    const id = hands ? hands.create(folder, { name: 'Manager' }) : store.sampleIn(folder)
    store.get(id)!.title = 'Manager'
    setManager(id)
    openManager()
  } catch (e) { store.notify('failed', `The manager couldn’t be started. ${e}`) }
}
export function openManager() {
  if (!store.get(prefs.manager)) return void newManager()
  if (prefs.rail === 'off' || store.raw[prefs.manager]) store.goToSession(prefs.manager)
  else store.openRoom()
}

const state = (s: Session) => (s.run === 'elsewhere' ? 'open in another terminal, so it can’t be messaged' : s.status === 'waiting' ? 'waits for the user' : store.busy(s) ? 'working' : s.awake ? 'idle' : 'asleep')
const line = (s: Session) => `- ${s.title} | id ${s.id} | ${s.folder}${s.gone ? ' (this folder no longer exists)' : ''} | ${state(s)} | last used ${s.when}${s.context ? ` | context ${s.context}% full` : ''}${s.agent ? ' | runs on Codex' : ''}`
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** How much the manager may set off before the user says something again. */
const MOST = 12
let since = { turn: '', n: 0 }

export const managerTools = ['find_sessions', 'read_session', 'show_session', 'find_folder', 'send_message', 'start_session', 'stop_session', 'move_folder']
export async function runManagerTool(m: Session, name: string, args: Record<string, unknown>): Promise<string> {
  if (!isManager(m.id) || !hands) throw 'This session is no longer the manager.'
  const target = () => {
    const s = store.sessions.find((x) => x.id === args.session)
    if (!s) throw 'No session has this id. Look it up with find_sessions.'
    if (s.id === m.id) throw 'That is this session.'
    return s
  }
  /** Checks the user's words, and that this doesn't go on forever by itself. */
  const message = (most: number) => {
    const words = (Array.isArray(args.words) ? args.words : [args.words]).filter((w): w is string => typeof w === 'string').slice(0, 12)
    if (!words.length) throw 'Give the user’s words.'
    const bad = notSaid(words, userSaid(m.turns, m.queued))
    if (bad !== undefined) throw `The user didn’t write this here: “${bad.slice(0, 160)}”. Use exact passages from the user’s messages in this conversation. Facts of your own go in note.`
    const turn = m.turns.findLast((t) => t.role === 'user')?.id ?? ''
    if (since.turn !== turn) since = { turn, n: 0 }
    if (since.n >= MOST) throw 'You have sent a lot since the user last wrote. Tell the user where things stand and wait.'
    since.n++
    return { text: compose(words, str(args.note, most)), words: words.join(' ').replaceAll(/\s+/g, ' ').slice(0, 200) }
  }
  switch (name) {
    case 'find_sessions': {
      const q = str(args.query, 200).toLowerCase().split(/\s+/).filter(Boolean), limit = Math.min(60, Number(args.limit) || 20)
      // What was said and which files came up tell more than a title.
      const inside = new Map(q.length ? (await call('search_sessions', { query: str(args.query, 200) }).catch(() => [])).map((h) => [h.id, h.text]) : [])
      const all = store.sessions.filter((s) => s.id !== m.id && (!s.fresh || s.awake) && (!q.length || inside.has(s.id) || q.every((w) => `${s.title} ${s.folder} ${s.files.join(' ')} ${s.places?.join(' ') ?? ''}`.toLowerCase().includes(w))))
      const work = prefs.work.slice(-15).map((w) => `- “${w.title}” | id ${w.session} | ${w.state === 'needs' ? 'waits for the user' : w.state} | asked ${w.own ? 'there by the user' : 'through the manager'}: ${w.words}`)
      return [all.length ? all.slice(0, limit).map((s) => line(s) + (inside.get(s.id) ? ` | says: ${inside.get(s.id)!.replaceAll(/\s+/g, ' ').slice(0, 160)}` : '')).join('\n') + (all.length > limit ? `\n${all.length - limit} more. Search with query.` : '') : 'No session matches.', work.length && `What sessions were last asked to do, the newest last:\n${work.join('\n')}`].filter(Boolean).join('\n\n')
    }
    case 'read_session': {
      const s = target()
      await hands.load(s)
      return `${line(s)}\n\n${tail(s.turns, Math.min(12, Number(args.messages) || 2)) || 'Nothing has been said yet.'}`
    }
    case 'show_session': { const s = target(), at = store.at; store.beside({ kind: 'session', id: s.id }); store.at = at; return `“${s.title}” is on the screen.` }
    case 'find_folder': {
      const s = target()
      if (!s.gone) return `${s.folder} exists.`
      await hands.load(s)
      const found = await findMoved(s)
      return found.length ? `${s.folder} no longer exists. It may be:\n${found.map((f) => `- ${f.folder} (${f.found ? `holds ${f.found} of the files its sessions changed` : 'has the same name'})`).join('\n')}` : `${s.folder} no longer exists, and nothing nearby looks like it. Ask the user where it is.`
    }
    case 'send_message': {
      const s = target()
      if (s.gone) throw 'The folder of this session no longer exists. Use find_folder.'
      if (s.run === 'elsewhere') throw 'This session is open in another terminal. The user has to close it there first.'
      if (s.ask || s.blocked) throw 'This session waits for the user’s answer to a request. Only the user can give it.'
      const { text, words } = message(1500), busy = store.busy(s)
      hands.send(s.id, text)
      note({ session: s.id, title: s.title, folder: s.folder, words, at: Date.now(), state: 'working' })
      return `Sent to “${s.title}”.${busy ? ' It gets it after its current step.' : ''} A report comes when it finishes.`
    }
    case 'start_session': {
      const folder = str(args.folder, 1000), title = str(args.title, 80)
      if (!/^([a-z]:[\\/]|\/|~)/i.test(folder) || !(await isFolder(folder))) throw `There is no folder “${folder}”. Give the full path of one that exists.`
      const { text, words } = message(6000), model = ['fable', 'opus', 'sonnet', 'haiku'].includes(args.model as string) ? (args.model as string) : undefined
      const id = hands.create(folder, { model, worktree: args.worktree === true, name: title || words.slice(0, 60) })
      const s = store.get(id)!
      s.title = title || words.slice(0, 60)
      hands.send(id, text)
      note({ session: id, title: s.title, folder, words, at: Date.now(), state: 'working' })
      return `Started “${s.title}”, id ${id}. A report comes when it finishes.`
    }
    case 'stop_session': { const s = target(); if (!store.busy(s)) return `“${s.title}” isn’t working.`; hands.stop(s.id); return `“${s.title}” was told to stop.` }
    case 'move_folder': { const n = await moveFolder(str(args.from, 1000), str(args.to, 1000)); return `${n} ${n === 1 ? 'session goes' : 'sessions go'} on in ${str(args.to, 1000)}.` }
  }
  throw `Muntin has no tool called ${name}.`
}

/** Remembers what was given out. The newest for each session counts. */
function note(w: Work) {
  prefs.work = [...prefs.work.filter((x) => x.session !== w.session), w].slice(-40)
  savePrefs()
}
export function dropWork(session: string) { prefs.work = prefs.work.filter((w) => w.session !== session); savePrefs() }

const lastAsked = (s: Session) => (s.turns.findLast((t) => t.role === 'user')?.blocks.map(source).join(' ') ?? '').replaceAll(/\s+/g, ' ').slice(0, 200)
const idle = new Map<string, number>()
let changed = 0
/** Follows the work that was given out, and tells the manager what came of it. */
export async function watchWork(now = Date.now()) {
  if (!hands) return
  // What the user starts in a session itself also counts. One message gives one entry.
  if (store.get(prefs.manager) && prefs.managerReports === 'all') for (const s of store.sessions) {
    if (s.id === prefs.manager || !s.awake || s.run !== 'ready' || (s.status !== 'running' && s.status !== 'waiting')) continue
    const old = prefs.work.find((w) => w.session === s.id)
    if (old && (old.state === 'working' || old.state === 'needs')) continue
    note({ session: s.id, title: s.title, folder: s.folder, words: lastAsked(s), at: s.used ?? now, state: 'working', own: true })
  }
  for (const w of prefs.work) {
    if (w.state === 'done' || w.state === 'stopped') continue
    const s = store.get(w.session)
    if (!s) continue
    let next: Work['state'] = 'working', said: string | undefined
    if (s.status === 'waiting') { next = 'needs'; const b = s.ask?.blocks.find((b) => b.t === 'ask'); said = b?.t === 'ask' ? b.command.slice(0, 300) : (s.blocked ?? 'A question or a plan') }
    if (next !== 'working' || store.busy(s) || s.queued?.length || s.run === 'starting') idle.delete(w.session)
    else {
      const from = idle.get(w.session) ?? now
      idle.set(w.session, from)
      if (!s.loaded) await hands.load(s)
      const last = s.turns.findLast((t) => t.role === 'claude' && t.blocks.some((b) => b.t === 'p')), done = !!last && (last.end ?? last.at ?? 0) > w.at
      // The answer is on disk a moment after the session says that it is done.
      if (now - from > (done ? 1500 : 10_000)) { next = done ? 'done' : 'stopped'; said = done ? tail([last], 1, 900).replace(/^Session:\n/, '') : gist(s).slice(0, 200) || undefined }
    }
    if (next === w.state) continue
    Object.assign(w, { state: next, said, title: s.title })
    // The message may not have been on disk yet when the work began.
    if (w.own) w.words = lastAsked(s)
    if (next === 'working') w.told = undefined
    changed = now
    savePrefs()
  }
  const m = store.get(prefs.manager), news = prefs.work.filter((w) => w.state !== 'working' && w.told !== w.state && w.session !== prefs.manager && (!w.own || prefs.managerReports === 'all'))
  // What the user is looking at needs no telling.
  if (document.hasFocus() && !store.peek) for (const w of news) if (w.own && w.session === store.current?.id) { w.told = w.state; news.splice(news.indexOf(w), 1); break }
  // A moment to answer a request before the manager hears of it, and for several to come together.
  if (!m || prefs.managerReports === 'off' || !news.length || now - changed < (news.some((w) => w.state === 'needs') ? 5000 : 1500)) return
  if (!hands.tell(m, report($state.snapshot(news)))) return
  for (const w of news) w.told = w.state
  savePrefs()
}
export function connectManager(h: Hands) { hands = h; setInterval(() => void watchWork().catch(console.error), 1000) }
/** The role and the work follow a session to its new id. */
export function followManager(from: string, to: string) {
  if (prefs.manager === from) prefs.manager = to
  for (const w of prefs.work) if (w.session === from) w.session = to
}
/** How a request of the manager reads. */
export function asked(tool: string, input: Record<string, any>): string | undefined {
  const title = store.get(String(input.session))?.title, body = [...(Array.isArray(input.words) ? input.words : []), input.note && `Note: ${input.note}`].filter(Boolean).join('\n\n')
  switch (tool) {
    case 'send_message': return `Send to “${title}”\n\n${body}`
    case 'start_session': return `Start “${input.title}” in ${input.folder}${input.worktree ? ', in its own worktree' : ''}${input.model ? `, with ${input.model}` : ''}\n\n${body}`
    case 'stop_session': return `Stop “${title}”`
    case 'move_folder': return `Use ${input.to}\nfor the sessions of ${input.from}`
  }
}
