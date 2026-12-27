/** The manager session: one conversation that passes work on to the others and says what came of it. */
import { keys } from './system'
import { gist } from './activity'
import { call } from './files.svelte'
import { findMoved, isFolder, moveFolder } from './folders.svelte'
import { isReport } from './exchange'
import { compose, CUT, inFull, newsLabel, newsRule, notSaid, report, tail, userSaid, worth, type News, type NewsLevel, type Work } from './manager'
import { prefs, savePrefs, sessionChoices } from './settings.svelte'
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
  rename(s: Session, name: string): void
  /** False when something still goes on in it, or would be lost. */
  sleep(s: Session): Promise<boolean>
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

/** How much the manager hears of a session. `own` false: what it would be without the session's own choice. */
export function newsOf(s: Session, own = true, started = true): NewsLevel {
  const rules = own ? prefs.news : prefs.news.filter((r) => r.on !== 'session'), all = prefs.managerReports
  return newsRule(rules, { id: s.id, folder: s.folder, tab: store.homeOf(s.id)?.id })?.level ?? (all === 'given' ? (started ? 'off' : 'all') : all)
}
/** What a session hears without a choice of its own, in words. */
export const inherited = (s: Session) => (prefs.managerReports === 'given' && newsOf(s, false, false) !== newsOf(s, false) ? 'only work it passed on' : newsLabel[newsOf(s, false)].toLowerCase())
/** Tabs that are gone take their choice with them, unless they can be reopened. */
export function setNews(on: News['on'], key: string, level: NewsLevel | '') {
  const known = (r: News) => r.on !== 'tab' || store.tabs.some((t) => t.id === r.key) || store.closed.some((c) => c.tab.id === r.key)
  prefs.news = [...prefs.news.filter((r) => known(r) && !(r.on === on && r.key === key)), ...(level ? [{ on, key, level }] : [])]
  savePrefs()
}
const said = { all: 'every time', important: 'only what is important', given: 'only work that the manager passed on', off: 'nothing' }
/** The tabs with their sessions, and what the user hears about each. */
function newsList(m: Session): string {
  const own = (on: News['on'], key: string) => prefs.news.find((r) => r.on === on && r.key === key)?.level
  const one = (s: Session) => `  - ${s.title} | id ${s.id} | news: ${said[newsOf(s)]}${own('session', s.id) ? ' (its own choice)' : ''}`
  const inTabs = new Set<string>(), tabs = store.tabs.map((t) => {
    const list = store.sessionsIn(t).filter((s) => s.id !== m.id), level = own('tab', t.id)
    for (const s of list) inTabs.add(s.id)
    return [`- Tab “${store.tabTitle(t)}” | id ${t.id}${t.id === store.tab ? ' | on screen now' : ''}${level ? ` | news: ${said[level]}` : ''}`, ...list.map(one)].join('\n')
  })
  const folders = prefs.news.flatMap((r) => (r.on === 'folder' ? [`- Folder ${r.key} | news: ${said[r.level]}`] : []))
  const others = store.sessions.filter((s) => !inTabs.has(s.id) && own('session', s.id)).map(one)
  return [`News by default: ${said[prefs.managerReports]}`, ...tabs, ...folders, ...(others.length ? ['- Not in a tab', ...others] : [])].join('\n')
}

const state = (s: Session) => (s.run === 'elsewhere' ? 'open in another terminal, so it can’t be messaged' : s.status === 'waiting' ? 'waits for the user' : store.busy(s) ? 'working' : s.awake ? 'idle' : 'asleep')
const line = (s: Session) => `- ${s.title} | id ${s.id} | ${s.folder}${s.gone ? ' (this folder no longer exists)' : ''} | ${state(s)} | last used ${s.when}${s.model ? ` | model ${s.model}` : ''}${s.context ? ` | context ${s.context}% full` : ''}${s.agent ? ' | runs on Codex' : ''}`
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** How much the manager may set off before the user says something again. */
const MOST = 12
let since = { turn: '', n: 0 }

export const managerTools = ['find_sessions', 'read_session', 'show_session', 'find_folder', 'set_news', 'organize', 'send_message', 'start_session', 'stop_session', 'move_folder']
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
    const said = userSaid(m.turns, m.queued), bad = notSaid(words, said)
    if (bad !== undefined) throw `The user didn’t write this here: “${bad.slice(0, 160)}”. Use exact passages from the user’s messages in this conversation. Facts of your own go in note.`
    const turn = m.turns.findLast((t) => t.role === 'user')?.id ?? ''
    if (since.turn !== turn) since = { turn, n: 0 }
    if (since.n >= MOST) throw 'You have sent a lot since the user last wrote. Tell the user where things stand and wait.'
    since.n++
    const full = inFull(words, said)
    return { text: compose(full, str(args.note, most)), words: full.join(' ').replaceAll(CUT, '').replaceAll(/\s+/g, ' ').slice(0, 200) }
  }
  /** Nothing that another session says in a report may change what the user set up. */
  const userAsked = async () => {
    await hands!.load(m)
    const last = m.turns.findLast((t) => t.role === 'user' || isReport(t))
    // The report may not be on disk yet, so when it was sent counts too.
    if ((!last || isReport(last) || (last.at ?? 0) < reported) && !m.queued?.length) throw 'Only the user can ask for this. Change it when they do.'
  }
  switch (name) {
    case 'find_sessions': {
      const q = str(args.query, 200).toLowerCase().split(/\s+/).filter(Boolean), limit = Math.min(60, Number(args.limit) || 20)
      // What was said and which files came up tell more than a title.
      const inside = new Map(q.length ? (await call('search_sessions', { query: str(args.query, 200) }).catch(() => [])).map((h) => [h.id, h.text]) : [])
      const all = store.sessions.filter((s) => s.id !== m.id && (!s.fresh || s.awake) && (!q.length || inside.has(s.id) || q.every((w) => `${s.title} ${s.folder} ${s.files.join(' ')} ${s.places?.join(' ') ?? ''}`.toLowerCase().includes(w))))
      const work = prefs.work.slice(-15).map((w) => `- “${w.title}” | id ${w.session} | ${w.state === 'needs' ? 'waits for the user' : w.state} | asked ${w.own ? 'there by the user' : 'through the manager'}: ${w.words}`)
      return [!q.length && `Tabs on the user’s screen, and what you are told about:\n${newsList(m)}`, all.length ? all.slice(0, limit).map((s) => line(s) + (inside.get(s.id) ? ` | says: ${inside.get(s.id)!.replaceAll(/\s+/g, ' ').slice(0, 160)}` : '')).join('\n') + (all.length > limit ? `\n${all.length - limit} more. Search with query.` : '') : 'No session matches.', work.length && `What sessions were last asked to do, the newest last:\n${work.join('\n')}`].filter(Boolean).join('\n\n')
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
    case 'set_news': {
      await userAsked()
      const levels: Record<string, NewsLevel | ''> = { every: 'all', important: 'important', none: 'off', inherit: '' }, todo: (() => void)[] = []
      for (const c of (Array.isArray(args.changes) ? args.changes : []).slice(0, 80) as Record<string, unknown>[]) {
        const id = str(c?.id, 1000), news = str(c?.news, 20), level = levels[news]
        if (c?.on === 'default') {
          if (news !== 'passed_on' && !level) throw 'The default can be every, important, passed_on or none.'
          todo.push(() => (prefs.managerReports = level || 'given'))
          continue
        }
        if (level === undefined) throw `${news || 'Nothing'} isn’t a choice for a session, tab or folder. Use every, important, none or inherit.`
        if (c.on === 'session') { if (id === m.id || !store.get(id)) throw `No other session has the id “${id}”. Look it up with find_sessions.` }
        else if (c.on === 'tab') { if (!store.tabs.some((t) => t.id === id)) throw `No tab has the id “${id}”. find_sessions lists them.` }
        else if (c.on !== 'folder') throw 'on is session, tab, folder or default.'
        else if (level && !(/^([a-z]:[\\/]|\/|~)/i.test(id) && await isFolder(id))) throw `There is no folder “${id}”. Give the full path of one that exists.`
        const on = c.on
        const key = on === 'folder' ? prefs.news.find((r) => r.on === on && r.key.toLowerCase() === id.replace(/[\\/]+$/, '').toLowerCase())?.key ?? id.replace(/[\\/]+$/, '') : id
        todo.push(() => setNews(on, key, level))
      }
      if (!todo.length && args.clear !== true) throw 'Give at least one change.'
      if (args.clear === true) prefs.news = []
      for (const change of todo) change()
      savePrefs()
      return `Saved. This is how it is now:\n${newsList(m)}`
    }
    case 'organize': {
      await userAsked()
      const changes = (Array.isArray(args.changes) ? args.changes : []).slice(0, 60) as Record<string, unknown>[], done: string[] = []
      if (!changes.length) throw 'Give at least one change.'
      let bad = 0
      for (const c of changes) try { done.push(`- ${await organize(m, c ?? {})}`) } catch (e) { bad++; done.push(`- Not done (${str(c?.do, 20)}): ${e}`) }
      if (bad === changes.length) throw done.join('\n')
      return `${done.join('\n')}\n\nThis is how it is now:\n${newsList(m)}`
    }
    case 'send_message': {
      const s = target()
      if (s.gone) throw 'The folder of this session no longer exists. Use find_folder.'
      if (s.run === 'elsewhere') throw 'This session is open in another terminal. The user has to close it there first.'
      if (s.ask || s.blocked) throw 'This session waits for the user’s answer to a request. Only the user can give it.'
      const { text, words } = message(1500), busy = store.busy(s)
      hands.send(s.id, text)
      // Nobody here sees when it is done.
      if (s.cloud) return `Sent to “${s.title}”, which works in Claude’s cloud. Muntin can’t tell you when it finishes. The user can open it on claude.ai.`
      note({ session: s.id, title: s.title, folder: s.folder, words, at: Date.now(), state: 'working' })
      return `Sent to “${s.title}”.${busy ? ' It gets it after its current step.' : ''} ${comes(s)}`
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
      return `Started “${s.title}”, id ${id}. ${comes(s)}`
    }
    case 'stop_session': { const s = target(); if (!store.busy(s)) return `“${s.title}” isn’t working.`; hands.stop(s.id); return `“${s.title}” was told to stop.` }
    case 'move_folder': { const n = await moveFolder(str(args.from, 1000), str(args.to, 1000)); return `${n} ${n === 1 ? 'session goes' : 'sessions go'} on in ${str(args.to, 1000)}.` }
  }
  throw `Muntin has no tool called ${name}.`
}

/** One change of the tool with this name. Says what was done, or throws why not. */
async function organize(m: Session, c: Record<string, unknown>): Promise<string> {
  const find = (id: unknown) => { const s = store.sessions.find((x) => x.id === id); if (!s) throw `No session has the id “${str(id, 80)}”. Look it up with find_sessions.`; return s }
  const one = () => { const s = find(c.session); if (s.id === m.id) throw 'That is this session.'; return s }
  const many = () => { const list = [...new Set((Array.isArray(c.sessions) ? c.sessions : [c.session]).map(find))]; if (list.some((s) => s.id === m.id)) throw 'This session has a place of its own.'; return list }
  const tab = () => { const t = store.tabs.find((x) => x.id === c.tab); if (!t) throw `No tab has the id “${str(c.tab, 80)}”. find_sessions lists them.`; return t }
  const name = str(c.name, 200).replaceAll(/\s+/g, ' ').slice(0, 80), titles = (list: Session[]) => list.map((s) => `“${s.title}”`).join(', ')
  switch (c.do) {
    case 'rename_session': {
      const s = find(c.session), was = s.title
      if (!name) throw 'Give a name.'
      if (s.run === 'elsewhere') throw `“${was}” is open in another terminal.`
      hands!.rename(s, name)
      return `“${was}” is now “${name}”.`
    }
    case 'sleep_session': {
      const s = one()
      if (!s.awake) return `“${s.title}” already sleeps.`
      if (s.run === 'elsewhere') throw `“${s.title}” is open in another terminal.`
      if (store.busy(s) || s.status !== 'idle') throw `“${s.title}” is working or waits for the user.`
      if (!(await hands!.sleep(s))) throw `Something still goes on in “${s.title}”, such as a background command, or it has something set for later. The user can still put it to sleep from its menu.`
      return `“${s.title}” sleeps. A message wakes it.`
    }
    case 'set_model': {
      const s = one(), change: Options = {}
      if (s.agent) throw `“${s.title}” runs on Codex. The user can change its model with a right-click on it.`
      for (const key of ['model', 'effort'] as const) {
        const v = str(c[key], 20)
        if (!v) continue
        if (v !== 'default' && !sessionChoices[key].some(([x]) => x === v)) throw `${v} isn’t a choice for ${key}.`
        change[key] = v === 'default' ? '' : v
      }
      if (!Object.keys(change).length) throw 'Give a model or an effort.'
      store.setOptions(s.id, change)
      return `“${s.title}” uses ${[change.model !== undefined && `the model ${change.model || 'set as default'}`, change.effort !== undefined && `${change.effort || 'the default'} effort`].filter(Boolean).join(' and ')} from its next message.`
    }
    case 'new_tab': {
      const list = many()
      if (!store.gather(list.map((s) => s.id), { name })) throw 'A tab holds up to 16 panes.'
      return `New tab${name ? ` “${name}”` : ''} with ${titles(list)}.`
    }
    case 'move_to_tab': {
      const t = tab(), list = many()
      if (!store.gather(list.map((s) => s.id), t.id)) throw `The tab “${store.tabTitle(t)}” has no room for ${list.length} more. A tab holds up to 16 panes.`
      return `${titles(list)} moved to the tab “${store.tabTitle(store.tabs.find((x) => x.id === t.id)!)}”.`
    }
    case 'take_out': { const list = many(); store.gather(list.map((s) => s.id)); return `${titles(list)} no longer in a tab. What they do goes on.` }
    case 'rename_tab': { const t = tab(), was = store.tabTitle(t); store.renameTab(t.id, name); return name ? `The tab “${was}” is now “${name}”.` : `The tab “${was}” is named after its sessions again.` }
    case 'close_tab': { const t = tab(), was = store.tabTitle(t); store.closeTab(t.id); return `Closed the tab “${was}”. Its sessions go on, and ${keys('Ctrl Shift T')} brings it back.` }
    case 'show_tab': { const t = tab(); store.goTab(t.id); return `The tab “${store.tabTitle(t)}” is on the screen.` }
  }
  throw 'do is rename_session, sleep_session, set_model, new_tab, move_to_tab, take_out, rename_tab, close_tab or show_tab.'
}

const comes = (s: Session) => (newsOf(s, true, false) === 'off' ? 'The user wants no news about it, so no report comes.' : 'A report comes when it finishes.')

/** Remembers what was given out. The newest for each session counts. */
function note(w: Work) {
  prefs.work = [...prefs.work.filter((x) => x.session !== w.session), w].slice(-40)
  savePrefs()
}
export function dropWork(session: string) { prefs.work = prefs.work.filter((w) => w.session !== session); savePrefs() }

const lastAsked = (s: Session) => (s.turns.findLast((t) => t.role === 'user')?.blocks.map(source).join(' ') ?? '').replaceAll(/\s+/g, ' ').slice(0, 200)
const idle = new Map<string, number>()
let changed = 0
/** When the manager last got a report. */
let reported = 0
/** Follows the work that was given out, and tells the manager what came of it. */
export async function watchWork(now = Date.now()) {
  if (!hands) return
  // What the user starts in a session itself also counts. One message gives one entry.
  if (store.get(prefs.manager)) for (const s of store.sessions) {
    if (s.id === prefs.manager || !s.awake || s.run !== 'ready' || (s.status !== 'running' && s.status !== 'waiting')) continue
    const old = prefs.work.find((w) => w.session === s.id)
    if (old && (old.state === 'working' || old.state === 'needs')) continue
    if (newsOf(s) === 'off') continue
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
  const m = store.get(prefs.manager)
  if (!m) return
  const news = prefs.work.filter((w) => {
    if (w.state === 'working' || w.told === w.state || w.session === prefs.manager) return false
    const s = store.get(w.session)
    if (worth(s ? newsOf(s, true, !!w.own) : prefs.managerReports === 'off' ? 'off' : 'all', w)) return true
    // Left out for good, so it doesn't come late when the choice changes.
    w.told = w.state
    return false
  })
  // What the user is looking at needs no telling, unless they asked for every time.
  if (document.hasFocus() && !store.peek) for (const w of news) if (w.own && w.session === store.current?.id && !prefs.news.some((r) => r.on === 'session' && r.key === w.session && r.level === 'all')) { w.told = w.state; news.splice(news.indexOf(w), 1); break }
  // A moment to answer a request before the manager hears of it, and for several to come together.
  if (!news.length || now - changed < (news.some((w) => w.state === 'needs') ? 5000 : 1500)) return
  if (!hands.tell(m, report($state.snapshot(news)))) return
  reported = now
  for (const w of news) w.told = w.state
  savePrefs()
}
export function connectManager(h: Hands) { hands = h; setInterval(() => void watchWork().catch(console.error), 1000) }
/** The role and the work follow a session to its new id. */
export function followManager(from: string, to: string) {
  if (prefs.manager === from) prefs.manager = to
  for (const w of prefs.work) if (w.session === from) w.session = to
  for (const r of prefs.news) if (r.on === 'session' && r.key === from) r.key = to
}
/** How a request of the manager reads. */
export function asked(tool: string, input: Record<string, any>): string | undefined {
  const m = store.get(prefs.manager), words: string[] = Array.isArray(input.words) ? input.words.filter((w: unknown) => typeof w === 'string') : [], said = m ? userSaid(m.turns, m.queued) : []
  // As it will be sent. Words that the user didn't write are refused later.
  const title = store.get(String(input.session))?.title, body = [...(notSaid(words, said) === undefined ? inFull(words, said) : words), input.note && `Note: ${input.note}`].filter(Boolean).join('\n\n')
  switch (tool) {
    case 'send_message': return `Send to “${title}”\n\n${body}`
    case 'start_session': return `Start “${input.title}” in ${input.folder}${input.worktree ? ', in its own worktree' : ''}${input.model ? `, with ${input.model}` : ''}\n\n${body}`
    case 'stop_session': return `Stop “${title}”`
    case 'move_folder': return `Use ${input.to}\nfor the sessions of ${input.from}`
  }
}
