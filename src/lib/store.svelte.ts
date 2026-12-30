import { isEmpty, putIn, takeOut } from './tabs'
import { blocksOf } from './pastes'
import { grid, insertSlot, mainAndSide, moveSlot, place, removeSlot, shape, SLOTS, slotsOf, type Side, type Tree } from './layout'
import type { Limit } from './limits'
import { reading } from './limits.svelte'
import { sample, sampleAgents, sampleLimits } from './sample'
import { prefs, savePrefs } from './settings.svelte'
import { viewOf, type View } from './claude'
import { base, cellKey, monitorLabel, noticeLabel, type monitorKinds, type Agent, type Block, type Cell, type Driver, type Reply, type FileCell, type MonitorKind, type Notice, type NoticeKind, type Options, type Choice, type Session, type Suggestion, type Todo, type VerifyDraft } from './types'

const uid = () => crypto.randomUUID()
const ago = (min: number) => new Date(Date.now() - min * 60_000)

export const layouts = {
  single: { label: 'Single', tree: grid(1) },
  cols: { label: 'Two columns', tree: grid(2) },
  rows: { label: 'Two rows', tree: grid(2, 1) },
  side: { label: 'Main and side', tree: mainAndSide() },
  '2x2': { label: '2 × 2', tree: grid(4) },
  '3x2': { label: '3 × 2', tree: grid(6) },
  '3x3': { label: '3 × 3', tree: grid(9) },
  '4x4': { label: '4 × 4', tree: grid(16) },
} satisfies Record<string, { label: string; tree: Tree }>
export const about = $state({ version: '', tested: '', build: 0, missing: false, signedOut: false })
export type LayoutName = keyof typeof layouts
/** A tab along the top, with a layout of its own. The tab in use keeps its layout in the store itself. */
export type WorkTab = { id: string; name: string; tree: Tree; cells: (Cell | null)[]; at: number }
const blankTab = (name = ''): WorkTab => ({ id: uid(), name, tree: grid(1), cells: Array(SLOTS).fill(null), at: 0 })
const session = (id: string): Cell => ({ kind: 'session', id })

/** All UI state. In the desktop app a driver runs Claude Code; in a browser, timers here play sample replies. */
export class Store {
  sessions = $state<Session[]>(sample())
  agents = $state<Session[]>(sampleAgents())
  /** What each slot holds. The layout says which slots are on screen, and where. */
  cells = $state<(Cell | null)[]>([
    session('auth'), session('docs'), { kind: 'monitor', view: 'usage' }, session('retry'),
    session('check'), { kind: 'monitor', view: 'activity' }, { kind: 'monitor', view: 'files' }, session('ci'),
    { kind: 'monitor', view: 'processes' }, session('csv'), session('icons'),
    { kind: 'monitor', view: 'command', name: 'Open pull requests', command: 'gh pr list', every: 60, output: '#214  Cache dependencies in CI    ready\n#212  Rewrite import dialog       draft\n#209  Bump lockfile               ready' },
    session('search'), null, null, null,
  ])
  tree = $state.raw<Tree>(grid(1))
  /** Size of the area that holds the panes. */
  area = $state({ w: 1280, h: 760 })
  at = $state(0)
  /** The focused slot once the mouse button is up, so a layout change can't move a button away mid-click. */
  front = $state(0)
  peek = $state<null | { cell: Cell; pinned: boolean; from?: DOMRect; back?: Cell }>(null)
  /** The session whose settings are open, and where. */
  panel = $state<null | { id: string; x: number; y: number }>(null)
  /** Rewind, a window of Muntin's own or what a command shows, for one session. */
  menu = $state<null | { id: string; what: 'rewind' | 'mcp' | 'skills' | 'claude' | 'command'; view?: View; turn?: string; command?: string
    /** Nothing has come yet. */ wait?: boolean; /** The terminal itself stands in the window. */ mirror?: boolean; /** Until it is closed by hand. */ stay?: boolean; /** What a command printed. */ said?: string }>(null)
  get menus(): Pick<Driver, 'boxed' | 'closeMenu' | 'rewindTo' | 'rewind'> { return this.driver ?? this.sample }
  /** Stands in for Claude Code in the browser preview. */
  private sample = {
    boxed: () => true, closeMenu: async () => {},
    rewindTo: async () => ({ title: 'Rewind', notes: ['The conversation goes back to before this message.', 'The code will be restored +1 -4 in refresh.ts.', '⚠ Restored files go back whole, losing later changes by anyone. Bash changes to other files are not undone.'], options: ['Restore code and conversation', 'Restore conversation', 'Restore code', 'Summarize from here', 'Summarize up to here', 'Never mind'] }),
    rewind: async (id: string, turn: string, option: string) => {
      const s = this.get(id)!, i = s.turns.findIndex((t) => t.id === turn)
      if (!/^Restore.*conversation/.test(option)) return
      this.drafts[id] = s.turns[i]!.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n')
      Object.assign(s, { turns: s.turns.slice(0, i), status: 'idle' })
    },
  }
  /** Opens Muntin's own window for a command that has one. */
  ownMenu(id: string, text: string): boolean {
    const s = this.get(id), rewind = /^\/(rewind|checkpoint|undo)$/.test(text), view = s?.agent ? undefined : viewOf(text)
    if (!s) return false
    // Muntin and Codex answer these, so they don't have to wait for the conversation.
    if (s.agent && (text === '/mcp' || text === '/skills')) { this.menu = { id, what: text === '/mcp' ? 'mcp' : 'skills' }; return true }
    if (view) { this.menu = { id, what: 'claude', view }; return true }
    if (!this.driver && text === '/remote-control') { s.remote ??= 'https://claude.ai/code/session_sample'; this.menu = { id, what: 'command', command: text }; return true }
    if (!rewind || s.status !== 'idle' || s.blocked || s.run === 'elsewhere') return false
    this.menu = { id, what: 'rewind' }
    return true
  }
  compare = $state<null | { folder: string; text: string }>(null)
  switcher = $state<null | 'replace' | 'split'>(null)
  settings = $state<null | string>(null)
  log = $state(false)
  verify = $state<VerifyDraft | null>(null)
  raw = $state<Record<string, boolean | 'card'>>({})
  /** A question to scroll to. A new object each time, so the same one can be asked for again. */
  found = $state.raw<null | { session: string; id: string }>(null)
  goTo(session: string, id: string) { this.raw[session] = false; this.found = { session, id }
    // A small pane shows no conversation, so it is raised.
    setTimeout(() => { if (this.found?.id === id && !this.peek && this.shown.some((c) => c?.kind === 'session' && c.id === session)) this.openPeek({ kind: 'session', id: session }, true) }, 150)
  }
  /** The work behind answers that was opened or folded by hand. */
  opened = $state<Record<string, boolean>>({})
  tabs = $state.raw<WorkTab[]>([blankTab()])
  tab = $state(this.tabs[0]!.id)
  drafts = $state<Record<string, string>>({})
  /** Long texts that stand as one line in those drafts. */
  pasted = $state<Record<string, string[]>>({})
  /** Answers to questions that are only half given, by request. */
  partial = $state<Record<string, { picked: Record<number, string[]>; other: Record<number, string>; own: Record<number, boolean>; change: string }>>({})
  /** The window has just come to the front. Where the pointer happens to be then means nothing. */
  back: { x: number; y: number } | true | null = null
  /** A word next to the pointer, such as that something was copied. */
  said = $state<{ text: string; x: number; y: number } | null>(null)
  pointer = { x: 0, y: 0 }
  say(text: string) { this.said = { text, ...this.pointer } }
  /** The tab whose preview is open. */
  look = $state('')
  /** When a key or button was last pressed. */
  touched = 0
  /** A dialog covers the page. */
  over = $derived(!!this.switcher || this.settings !== null || !!this.menu || !!this.compare)
  /** Pictures that aren't sent yet, for each session. */
  pictures = $state<Record<string, string[]>>({})
  notices = $state<Notice[]>([
    { id: 'n1', kind: 'needs', session: 'auth', text: 'npm test -- src/auth', at: ago(1), read: false },
    { id: 'n2', kind: 'conflict', session: 'retry', text: 'src/http/client.ts was also changed by “Cache dependencies in CI”', at: ago(3), read: false },
    { id: 'n3', kind: 'reply', session: 'check', text: 'Partly true, with a serious bug.', at: ago(2), read: false },
    { id: 'n4', kind: 'done', session: 'ci', text: 'The cache key now uses the lockfile hash.', at: ago(38), read: true },
  ])
  toasts = $state<string[]>([])
  /** The usage limits of Claude and Codex. src/lib/limits.svelte.ts keeps them. */
  limits = $state<Limit[]>(sampleLimits())
  /** Muntin's folder in Documents. */
  home = $state('')
  /** `installed`: this copy came from the setup file. `ready`: the version that has been downloaded. `waiting`: install it once nothing is working. */
  update = $state({ version: '', installed: false, ready: '', checked: 0, checking: false, waiting: false, busy: 0, error: '', /** Files whose changes would be lost. */ files: [] as { folder: string; path: string }[], check: async () => {}, install: async () => {} })
  /** `on`: Codex is installed and shown. */
  codex = $state<{
    on: boolean; version: string
    /** `out`: it can't answer before someone signs in. `expired`: it refused the account it has. */
    out: boolean; expired: boolean; account: null | { kind: string; who: string; plan: string }
    /** Signing in, or why it didn't work. */
    login: null | { id: string; url: string; code: string; error: string; starting: boolean; /** A code is used because this computer couldn't wait for the browser. */ instead: boolean }
  }>({ on: false, version: '', out: false, expired: false, account: null, login: null })
  driver = $state.raw<Driver | null>(null)
  ready = $state(true)
  /** The start screen, over the layout from last time. `folder` is where Muntin was opened. */
  start = $state<null | { folder?: string }>(null)

  slots = $derived(slotsOf(this.tree))
  shown = $derived(this.slots.map((i) => this.cells[i] ?? null))
  /** The preset that the layout still looks like, if any. */
  layout = $derived((Object.keys(layouts) as LayoutName[]).find((k) => shape(layouts[k].tree) === shape(this.tree)))
  current = $derived.by((): Session | undefined => {
    const c = this.peek?.cell ?? this.cells[this.at]
    const id = c?.kind === 'session' ? c.id : this.shown.find((x) => x?.kind === 'session')
    return this.get(typeof id === 'string' ? id : id?.kind === 'session' ? id.id : '')
  })
  unread = $derived(this.notices.filter((n) => !n.read).length)

  /** Clears the sample data and hands control to Claude Code. */
  /** A new session can start under another id than the one it was made with. */
  moveId(from: string, to: string) {
    const swap = (c: Cell | null): Cell | null => (c?.kind === 'session' && c.id === from ? { kind: 'session', id: to } : c)
    this.cells = this.cells.map(swap)
    this.tabs = this.tabs.map((t) => ({ ...t, cells: t.cells.map(swap) }))
    if (this.peek) this.peek = { ...this.peek, cell: swap(this.peek.cell)! }
    if (this.panel?.id === from) this.panel.id = to
    for (const map of [this.drafts, this.pasted, this.pictures, this.raw, prefs.options, prefs.names] as Record<string, unknown>[]) if (from in map) { map[to] = map[from]; delete map[from] }
    prefs.pinned = prefs.pinned.map((p) => (p === from ? to : p))
    if (prefs.manager === from) prefs.manager = to
    for (const w of prefs.work) if (w.session === from) w.session = to
    for (const r of prefs.news) if (r.on === 'session' && r.key === from) r.key = to
    for (const t of prefs.todos) if (t.session === from) t.session = to
    for (const n of this.notices) if (n.session === from) n.session = to
    const s = this.sessions.find((x) => x.id === from)
    if (s) s.id = to
    savePrefs()
  }
  goLive(driver: Driver) {
    this.driver = driver
    this.ready = false
    this.sessions = []
    this.agents = []
    this.cells = Array(SLOTS).fill(null)
    this.notices = []
    this.limits = []
  }

  get = (id: string) => this.sessions.find((s) => s.id === id) ?? this.agents.find((s) => s.id === id)
  /** Agents worth showing next to their session, working ones first. */
  agentsOf = (id: string) => this.agents.filter((a) => a.parent === id && (a.status === 'running' || a.recent)).sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running'))
  busy = (s: Session) => s.status === 'running' || this.agents.some((a) => a.parent === s.id && !a.cloud && a.status === 'running') || (s.run === 'elsewhere' && Date.now() - (s.modified ?? 0) < 30_000)
  /** Sessions that an update left on the version before, and those that shall stay there for now. */
  older = () => this.sessions.filter((s) => s.old)
  keepOld = $state<Record<string, boolean>>({})
  /** Raises an agent over its session. Closing it goes back to what was raised before. */
  inCloud = (id: string) => this.agents.filter((a) => a.cloud && a.parent === id).length
  openAgent(id: string, from?: DOMRect) { this.peek = { cell: session(id), pinned: true, from, back: this.peek?.cell } }
  closePeek() { const back = this.peek?.back; this.verify = null; this.peek = back ? { cell: back, pinned: true } : null }
  /** Right-clicking selected text or a text box keeps its usual meaning. */
  openPanel(e: MouseEvent, id: string) {
    if (getSelection()?.toString() || (e.target as Element).closest('textarea, input, .cm-editor, .xterm')) return
    e.preventDefault()
    e.stopPropagation()
    this.panel = { id, x: e.clientX, y: e.clientY }
  }
  renameSession(id: string, name: string) { if (this.driver) this.driver.rename(id, name); else { const s = this.get(id); if (s) s.title = name } }
  setOptions(id: string, change: Options) {
    prefs.options[id] = { ...prefs.options[id], ...change }
    savePrefs()
    this.driver?.setOptions(id, prefs.options[id])
  }
  /** Gives one prompt to several new sessions, each with its own model. */
  runCompare(folder: string, text: string, picks: Choice[], how: 'plan' | 'ask' | 'worktree') {
    const ids = picks.map(({ agent, model, name }) => {
      const options: Options = how === 'worktree' ? { worktree: true } : { mode: agent === 'codex' ? (how === 'plan' ? 'no-edits' : 'read-only') : how === 'plan' ? 'plan' : 'manual' }
      const id = this.driver?.create(folder, true, { ...options, model }, agent) ?? uid()
      if (!this.driver) this.sessions.unshift({ id, title: '', folder, when: 'now', status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [] })
      const s = this.get(id)!
      s.title = `${agent === 'codex' && !model ? 'Codex' : name}: ${text.split('\n')[0]!.slice(0, 60)}`
      if (agent === 'codex') s.named = s.title
      return id
    })
    this.compare = null
    this.openMany(ids, false)
    for (const id of ids) this.send(id, text, [])
  }
  addTodos(items: Todo[]) { prefs.todos = [...prefs.todos, ...items]; savePrefs(); this.notify('note', items.length === 1 ? `Added to your to-dos: ${items[0]!.text}` : `Added ${items.length} to-dos.`) }
  suggest(s: Session, list: Suggestion[]) { s.suggested = list; this.notify('note', list.length === 1 ? `Suggests a new session: ${list[0]!.title}` : `Suggests ${list.length} sessions.`, s.id) }
  /** Starts the suggested sessions that are ticked, next to what is open. */
  startSuggested(id: string) {
    const s = this.get(id)
    const list = $state.snapshot(s?.suggested ?? []).filter((x) => x.on && x.prompt.trim())
    if (!s || !list.length) return
    s.suggested = undefined
    const ids = list.map((x) => {
      const made = this.driver?.create(s.folder, true, { model: x.model, worktree: x.worktree, name: x.title }) ?? uid()
      if (!this.driver) this.sessions.unshift({ id: made, title: '', folder: s.folder, when: 'now', status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [] })
      this.get(made)!.title = x.title
      return made
    })
    this.openMany(ids, true)
    list.forEach((x, i) => this.send(ids[i]!, x.prompt, []))
  }
  showFile(folder: string, path: string, line?: number, note?: string) {
    const focus = this.at
    this.openFile(folder, path)
    const c = this.cells[this.at]
    if (c?.kind === 'file') c.at = { line, note, n: (c.at?.n ?? 0) + 1 }
    this.at = focus // Claude opened it, so typing stays where it was.
  }
  startTodo(t: Todo) {
    if (!this.driver) return
    this.peek = null
    t.session = this.driver.create(t.folder, true)
    savePrefs()
    this.send(t.session, t.text, [])
  }
  noticesFor = (id: string) => this.notices.filter((n) => !n.read && n.session === id)

  // Tabs
  view = (t: WorkTab): Pick<WorkTab, 'tree' | 'cells'> => (t.id === this.tab ? { tree: this.tree, cells: this.cells } : t)
  tabTitle(t: WorkTab): string {
    if (t.name) return t.name
    const v = this.view(t), cells = slotsOf(v.tree).flatMap((i) => v.cells[i] ?? [])
    const names = [...cells.filter((c) => c.kind === 'session'), ...cells.filter((c) => c.kind !== 'session')].map((c) => this.title(c)).filter(Boolean)
    return names.length ? names[0]! + (names.length > 1 ? ` +${names.length - 1}` : '') : 'New tab'
  }
  /** Every tab as it is now, for saving. */
  allTabs = (): WorkTab[] => this.tabs.map((t) => (t.id === this.tab ? { ...t, tree: this.tree, cells: $state.snapshot(this.cells), at: this.at } : t))
  /** Shows one of `tabs`, which hold every layout as it should be. */
  useTabs(tabs: WorkTab[], id: string) {
    const t = tabs.find((x) => x.id === id) ?? tabs[0]!
    this.tabs = tabs
    this.start = null
    this.peek = null
    this.verify = null
    this.tab = t.id
    this.tree = t.tree
    this.cells = structuredClone(t.cells)
    this.at = slotsOf(t.tree).includes(t.at) ? t.at : slotsOf(t.tree)[0]!
    const c = this.cells[this.at]
    if (c?.kind === 'session') this.markRead(c.id)
  }
  /** The tabs with the sessions in them, for the phone. */
  phoneTabs() { return this.allTabs().map((t) => { const v = this.view(t); return { id: t.id, name: this.tabTitle(t), ids: slotsOf(v.tree).flatMap((i) => { const c = v.cells[i]; return c?.kind === 'session' ? [c.id] : [] }) } }) }
  goTab(id: string) { if (id !== this.tab) this.useTabs(this.allTabs(), id) }
  stepTab(by: number) { const i = this.tabs.findIndex((t) => t.id === this.tab), n = this.tabs.length; this.goTab(this.tabs[(i + by + n) % n]!.id) }
  /** As in a browser: 9 is the last one, however many there are. */
  nthTab(n: number) { const t = n === 9 ? this.tabs.at(-1) : this.tabs[n - 1]; if (t) this.goTab(t.id) }
  addTab(name = '') { const t = blankTab(name); this.useTabs([...this.allTabs(), t], t.id) }
  /** Only the layout goes. The sessions in it keep running. */
  closeTab(id: string) {
    const all = this.allTabs(), i = all.findIndex((t) => t.id === id), rest = all.filter((t) => t.id !== id)
    if (i < 0) return
    if (this.tabTitle(all[i]!) !== 'New tab') this.closed = [...this.closed.slice(-9), { tab: $state.snapshot(all[i]!) as WorkTab, i }]
    if (!rest.length) rest.push(blankTab())
    if (id === this.tab) this.useTabs(rest, rest[Math.min(i, rest.length - 1)]!.id)
    else this.tabs = rest
  }
  /** The tabs closed last, the newest at the end. */
  closed = $state.raw<{ tab: WorkTab; i: number }[]>([])
  reopenTab() {
    const last = this.closed.at(-1)
    if (!last) return this.say('No closed tab')
    this.closed = this.closed.slice(0, -1)
    const t = { ...last.tab, cells: last.tab.cells.map((c) => (c?.kind === 'session' && !this.get(c.id) ? null : c)) }
    // An empty tab stands in for the last one that was closed.
    const all = this.allTabs().filter((x, _, list) => list.length > 1 || this.tabTitle(x) !== 'New tab')
    this.useTabs(all.toSpliced(last.i, 0, t), t.id)
  }
  renameTab(id: string, name: string) { this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, name } : t)) }
  /** Puts sessions together in a tab, or in a new one, out of the tabs they are in. Without `to` they only leave those.
   *  You stay in the tab you are in, unless nothing is left of it. False when they don't fit. */
  gather(ids: string[], to?: string | { name: string }): boolean {
    const made = typeof to === 'object' ? blankTab(to.name) : undefined, id = made?.id ?? (to as string | undefined)
    const was = [...this.allTabs(), ...(made ? [made] : [])]
    let all = was.map((t) => ({ ...t, ...takeOut(t, t.id === id ? [] : ids) }))
    if (id) {
      const t = all.find((x) => x.id === id), here = t ? this.sessionsIn(t).map((s) => s.id) : []
      const next = t && putIn(t, ids.filter((x) => !here.includes(x)).map(session))
      if (!next) return false
      all = all.map((x) => (x === t ? { ...x, ...next } : x))
    }
    // A tab that this emptied goes, unless it has a name of its own.
    all = all.filter((t, i) => t.id === id || t.name || !isEmpty(t) || isEmpty(was[i]!))
    if (!all.length) all.push(blankTab())
    const now = all.find((t) => t.id === this.tab)
    if (!now) this.useTabs(all, id ?? all[0]!.id)
    else { this.tabs = all; this.tree = now.tree; this.cells = structuredClone(now.cells); this.at = now.at }
    return true
  }
  reorderTab(id: string, onto: string) {
    const list = [...this.tabs], from = list.findIndex((t) => t.id === id), to = list.findIndex((t) => t.id === onto)
    if (from < 0 || to < 0) return
    list.splice(to, 0, ...list.splice(from, 1))
    this.tabs = list
  }
  /** The manager's chat is on screen beside the panes. */
  room = $state(false)
  /** Set while the chat is opened by hand, so that it takes the keyboard. In a narrow window nothing else opens the side bar. */
  toRoom = $state(false)
  /** This session is in a pane of this tab or in front of them. */
  placed = (id: string) => this.slotOf(id) >= 0 || (this.peek?.cell.kind === 'session' && this.peek.cell.id === id)
  /** The manager has a place of its own, unless you put it in a pane or hid the side bar. */
  roomFor = (id: string) => !!id && id === prefs.manager && prefs.rail !== 'off' && this.slotOf(id) < 0 && !this.tabOf(id)
  openRoom() {
    const id = prefs.manager, i = this.slotOf(id)
    if (i >= 0) this.closePane(i)
    if (this.peek?.cell.kind === 'session' && this.peek.cell.id === id) this.peek = null
    this.start = null
    this.switcher = null
    prefs.side = 'manager'
    this.toRoom = true
    savePrefs()
    this.markRead(id)
    this.focusRoom()
  }
  focusRoom() { setTimeout(() => document.querySelector<HTMLElement>('.room textarea[id^=in-]')?.focus({ preventScroll: true })) }
  /** Moves a pane, or shows something else, in another tab. Without a tab, it gets a new one. */
  sendTo(id: string | null, what: number | Cell) {
    if (typeof what === 'number' && id === this.tab) return
    const cell = typeof what === 'number' ? $state.snapshot(this.cells[what]) : what
    if (!cell) return
    if (typeof what === 'number') this.closePane(what)
    if (id) this.goTab(id); else this.addTab()
    this.beside(cell)
  }
  /** Another tab that has this session on screen. */
  tabOf = (id: string) => (this.slotOf(id) >= 0 ? undefined : this.tabs.find((t) => t.id !== this.tab && slotsOf(t.tree).some((i) => { const c = t.cells[i]; return c?.kind === 'session' && c.id === id })))

  /** The tab that has this session in its layout. */
  homeOf = (id: string) => (this.slotOf(id) >= 0 ? this.tabs.find((t) => t.id === this.tab) : this.tabOf(id))
  sessionsIn(t: WorkTab): Session[] {
    const v = this.view(t)
    return slotsOf(v.tree).flatMap((i) => { const c = v.cells[i]; return (c?.kind === 'session' && this.get(c.id)) || [] })
  }

  // Layout
  /** The slot on screen that holds this, or -1. */
  private slotOf = (key: string) => this.slots.find((i) => { const c = this.cells[i]; return c && cellKey(c) === key }) ?? -1
  title(c: Cell | null): string {
    if (!c) return ''
    if (c.kind === 'session') return this.get(c.id)?.title ?? ''
    if (c.kind === 'monitor') return c.view === 'command' ? c.name : monitorLabel[c.view]
    if (c.kind === 'changes') return `Changes in ${base(c.folder)}`
    return c.path ? base(c.path) : `Files in ${base(c.folder)}`
  }
  /** Uses a new layout. What was on screen fills it first, then what was hidden. */
  arrange(tree: Tree, first: (Cell | null)[] = this.shown) {
    const focus = this.cells[this.at]
    const keys = new Set<string>()
    const all = [...first, ...this.shown, ...this.cells].filter((c): c is Cell => !!c && !keys.has(cellKey(c)) && !!keys.add(cellKey(c)))
    const cells: (Cell | null)[] = Array(SLOTS).fill(null)
    const slots = slotsOf(tree)
    ;[...slots, ...Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !slots.includes(i))].forEach((slot, n) => { cells[slot] = all[n] ?? null })
    this.cells = cells
    this.tree = tree
    const at = focus ? this.slotOf(cellKey(focus)) : -1
    this.at = at >= 0 ? at : slots[0]!
  }
  setLayout(name: LayoutName) { this.start = null; this.arrange(layouts[name].tree) }
  /** Opens several sessions, on their own or next to what is already open. */
  openMany(ids: string[], keep: boolean) {
    // A layout that took some arranging stays in its tab.
    if (!keep && this.shown.filter((c) => c).length > 1) this.addTab()
    this.start = null
    this.switcher = null
    this.peek = null
    if (keep) {
      const cells = [...this.shown.filter((c) => c !== null && !(c.kind === 'session' && ids.includes(c.id))), ...ids.map(session)].slice(0, SLOTS)
      this.arrange(grid(cells.length), cells)
    } else this.arrange(grid(Math.min(ids.length, SLOTS)), ids.slice(0, SLOTS).map(session))
    this.at = Math.max(0, this.slotOf(ids[0]!))
    for (const id of ids) this.markRead(id)
  }
  swap(a: number, b: number) {
    const held = this.cells[a]!
    this.cells[a] = this.cells[b]!
    this.cells[b] = held
    this.at = b
  }
  /** Moves a pane to one side of another. */
  move(from: number, to: number, side: Side) { this.tree = moveSlot(this.tree, from, to, side); this.at = from }
  /** Takes an empty pane out of the layout, and its neighbours fill the space. */
  closeSlot(i: number) {
    const rest = removeSlot(this.tree, i)
    if (rest === null) return
    this.tree = rest
    if (this.at === i) this.at = this.slots[0]!
  }
  put(i: number, cell: Cell | null) {
    const was = cell ? this.cells.findIndex((c) => c && cellKey(c) === cellKey(cell)) : -1
    if (was >= 0 && was !== i) this.cells[was] = null
    this.cells[i] = cell
  }
  /** A slot that isn't on screen, or nothing when all are. */
  private spare(cell: Cell): number | undefined {
    const off = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !this.slots.includes(i))
    return off.find((i) => { const c = this.cells[i]; return !c || cellKey(c) === cellKey(cell) }) ?? off[0]
  }
  /** Puts something that was dragged in on one side of a pane, or in its place. */
  drop(cell: Cell, target: number, to: Side | 'middle') {
    const here = this.slotOf(cellKey(cell))
    if (here === target) return
    if (here >= 0) return to === 'middle' ? this.swap(here, target) : this.move(here, target, to)
    const slot = to === 'middle' ? undefined : this.spare(cell)
    if (slot !== undefined) this.tree = insertSlot(this.tree, target, to as Side, slot)
    this.put(slot ?? target, cell)
    this.at = slot ?? target
    if (cell.kind === 'session') this.markRead(cell.id)
  }
  /** Moves a pane to another place in reading order. The layout keeps its shape. */
  reorder(from: number, to: number) {
    const slots = this.slots
    if (from === to || !(from in slots) || !(to in slots)) return
    const cells = slots.map((i) => this.cells[i] ?? null)
    cells.splice(to, 0, ...cells.splice(from, 1))
    slots.forEach((slot, i) => { this.cells[slot] = cells[i]! })
    this.at = slots[to]!
  }
  /** Takes a pane off the screen. The last one stays, empty. */
  closePane(i: number) { this.put(i, null); this.closeSlot(i) }
  /** Shows a cell in an empty pane, or splits the focused one. */
  beside(cell: Cell) {
    this.start = null
    const here = this.slotOf(cellKey(cell))
    if (here >= 0) { this.at = here; return }
    let slot = this.slots.find((i) => !this.cells[i]) ?? -1
    if (slot < 0) {
      const free = this.spare(cell)
      if (free === undefined) { this.peek = { cell, pinned: true }; return }
      const r = place(this.tree).panes.find((p) => p.slot === this.at)
      this.tree = insertSlot(this.tree, r ? this.at : this.slots[0]!, r && r.w * this.area.w < r.h * this.area.h ? 'bottom' : 'right', free)
      slot = free
    }
    this.put(slot, cell)
    this.at = slot
  }
  /** Opens a file in the folder's editor. Without a path, the editor asks which one. */
  openFile(folder: string, path = '') {
    const cell: Cell = { kind: 'file', folder, path }
    const old = this.cells.find((c) => c?.kind === 'file' && c.folder === folder)
    if (old?.kind === 'file') { old.at = undefined; if (path) { old.path = path; old.read = false } old.pick = !path; this.peek = null; this.beside(old); return }
    this.peek = null
    this.beside(cell)
  }
  /** Opens a file that a conversation names. One editor is enough for that, whatever the folder. */
  openFound(f: { folder: string; path: string }, line?: number) {
    const read = !line && /\.(md|markdown)$/i.test(f.path)
    const i = this.slots.find((i) => this.cells[i]?.kind === 'file' && cellKey(this.cells[i]!) === cellKey({ kind: 'file', ...f })) ?? this.slots.find((i) => this.cells[i]?.kind === 'file')
    const c = i === undefined ? undefined : this.cells[i]
    this.peek = null
    if (c?.kind === 'file') { Object.assign(c, { ...f, read, pick: false, at: line ? { line, n: (c.at?.n ?? 0) + 1 } : undefined }); this.at = i! }
    else this.beside({ kind: 'file', ...f, read, at: line ? { line, n: 1 } : undefined })
  }
  setPath(cell: FileCell, path: string) { cell.path = path; cell.pick = false; cell.read = false; cell.at = undefined }
  setRead(cell: FileCell, on: boolean) { cell.read = on }
  hideNote(cell: FileCell) { if (cell.at) cell.at.note = undefined }
  pickFile(cell: FileCell, on: boolean) { cell.pick = on }
  openChanges(folder: string) { this.peek = null; this.beside({ kind: 'changes', folder }) }
  togglePin(id: string) { prefs.pinned = prefs.pinned.includes(id) ? prefs.pinned.filter((p) => p !== id) : [...prefs.pinned, id]; savePrefs() }
  saveWorkspace(name: string) {
    const w = { name, tree: this.tree, cells: $state.snapshot(this.cells).map((c, i) => (this.slots.includes(i) ? c : null)) }
    prefs.workspaces = [...prefs.workspaces.filter((x) => x.name !== name), w]
    savePrefs()
  }
  openWorkspace(name: string) {
    const w = $state.snapshot(prefs.workspaces).find((x) => x.name === name)
    if (!w) return
    // A tab in use keeps what it shows.
    if (this.shown.some((c) => c)) this.addTab(name); else this.renameTab(this.tab, name)
    this.start = null
    this.peek = null
    this.tree = w.tree
    this.cells = Array.from({ length: SLOTS }, (_, i) => { const c = w.cells[i] ?? null; return c?.kind === 'session' && !this.get(c.id) ? null : c })
    this.at = this.slots[0]!
  }
  /** Makes a folder in Documents\Muntin and starts there. */
  async newWorkspace(name: string) {
    try { const folder = await this.driver?.makeFolder(name.trim()); if (folder) this.newSession(folder) } catch (e) { this.notify('failed', `The folder couldn’t be made. ${e}`) }
  }
  newSession(folder: string) {
    if (this.driver) { this.driver.create(folder, false, undefined, this.codex.on ? prefs.agent : 'claude'); return }
    this.openMany([this.sampleIn(folder)], false)
  }
  sampleIn(folder: string) {
    const id = uid()
    this.sessions.unshift({ id, title: 'New session', folder, when: 'now', status: 'idle', turns: [], context: 0, awake: false, mb: 0, files: [], fresh: true })
    return id
  }
  show(id: string, mode: 'replace' | 'split' = 'split') {
    // On the start screen, one chosen session opens on its own.
    if (this.start) return this.openMany([id], false)
    this.switcher = null
    if (this.roomFor(id)) return this.goToSession(id)
    const other = this.tabOf(id)
    if (other) this.goTab(other.id)
    const cell = session(id)
    if (mode === 'split') this.beside(cell)
    else {
      const here = this.slotOf(id)
      if (here >= 0) this.at = here
      else {
        const was = this.cells.findIndex((c) => c?.kind === 'session' && c.id === id)
        if (was >= 0) { const at = this.at; this.swap(was, at) }
        else this.cells[this.at] = cell
      }
      if (this.peek) this.peek = { cell, pinned: true }
    }
    this.markRead(id)
  }
  /** A dashboard chosen in the session list goes where a session would. */
  showBoard(view: (typeof monitorKinds)[number]) {
    const cell: Cell = { kind: 'monitor', view }, split = this.switcher === 'split'
    this.start = null
    this.switcher = null
    if (split || this.slotOf(view) >= 0) this.beside(cell)
    else this.put(this.at, cell)
  }
  openPeek(cell: Cell, pinned: boolean, from?: DOMRect) {
    this.start = null
    this.peek = { cell, pinned, from }
    if (cell.kind === 'session') this.markRead(cell.id)
  }
  toggleTerminal(id = this.current?.id) {
    if (!id) return
    if (this.driver) this.driver.terminal(id)
    else this.raw[id] = this.raw[id] !== true
  }
  openMonitor(view: Exclude<MonitorKind, 'command'>) { this.openPeek({ kind: 'monitor', view }, true) }

  // Notices
  watching = (id: string) => {
    if (this.driver && !document.hasFocus()) return false
    if (this.peek) return this.peek.cell.kind === 'session' && this.peek.cell.id === id
    if (this.room && id === prefs.manager) return true
    const c = this.cells[this.at]
    const r = place(this.tree).panes.find((p) => p.slot === this.at)
    return !!r && r.w * this.area.w >= 430 && r.h * this.area.h >= 340 && c?.kind === 'session' && c.id === id
  }
  /** Hears of each notice, for the phone. */
  onNotice?: (n: Notice) => void
  /** `show`: the session itself doesn't say this, so it is shown even while you look at it. */
  notify(kind: NoticeKind, text: string, id?: string, show = false, request?: string) {
    const seen = !show && !!id && this.watching(id)
    const n: Notice = { id: uid(), kind, session: id, request, text, at: new Date(), read: seen }
    this.notices.unshift(n)
    this.onNotice?.(n)
    if (this.notices.length > 400) this.notices.length = 300
    if (seen || !prefs.popups[kind]) return
    if (prefs.flash && !document.hasFocus()) this.driver?.attention(kind === 'needs')
    this.toasts = [n.id, ...this.toasts].slice(0, 3)
    if (kind !== 'needs') setTimeout(() => this.dropToast(n.id), 7000)
  }
  dropToast(id: string) { this.toasts = this.toasts.filter((t) => t !== id) }
  markRead(id: string) {
    for (const n of this.notices) if (n.session === id) n.read = true
    this.toasts = this.toasts.filter((t) => this.notices.find((n) => n.id === t)?.session !== id)
  }
  openNotice(n: Notice) {
    n.read = true
    this.dropToast(n.id)
    this.log = false
    if (n.session) this.goToSession(n.session)
    else if (n.kind === 'limit') this.openMonitor('usage')
    else this.log = true
  }

  /** Shows a session where it is, raised so that it can be answered. */
  goToSession(id: string) {
    // A terminal doesn't fit beside the panes.
    if (this.roomFor(id) && !this.raw[id]) return this.openRoom()
    if (this.tabOf(id)) { this.show(id); return }
    this.start = null
    const i = this.slotOf(id)
    if (i >= 0) this.at = i
    if (this.slots.length === 1 && i >= 0) { this.peek = null; this.markRead(id) }
    else this.openPeek(session(id), true)
  }
  /** Sessions that wait for you, the longest wait first. */
  needy = $derived(this.sessions.filter((s) => s.status === 'waiting').sort((a, b) => (a.askedAt ?? 0) - (b.askedAt ?? 0)))
  /** Goes to the next session that waits for you. When none does, to the next one with something new. */
  nextNeedy() {
    const news = () => [...new Set(this.notices.filter((n) => !n.read && n.session && this.get(n.session)).map((n) => n.session!))].reverse()
    const ids = this.needy.length ? this.needy.map((s) => s.id) : news()
    if (!ids.length) return this.say('Nothing needs you')
    const i = ids.indexOf(document.activeElement?.closest('.room') ? prefs.manager : this.current?.id ?? '')
    if (i >= 0 && ids.length === 1 && this.watching(ids[0]!)) return this.say('This is the only one')
    this.goToSession(ids[(i + 1) % ids.length]!)
  }

  // Sessions
  sleep(id: string) { if (this.driver) return this.driver.sleep(id); const s = this.get(id); if (s && s.status === 'idle') { s.awake = false; s.mb = 0 } }
  /** Starts a process only when a session is used, and rests an idle one at the limit. */
  private wake(s: Session) {
    if (s.awake) return
    const awake = this.sessions.filter((x) => x.awake)
    const idle = awake.filter((x) => x.status === 'idle').at(-1)
    if (awake.length >= prefs.maxAwake && idle) this.sleep(idle.id)
    s.awake = true
    s.mb = 240
  }
  private reply(id: string, blocks: Block[], kind: NoticeKind, ms = 1200) {
    const s = this.get(id)!
    this.wake(s)
    s.status = 'running'
    setTimeout(() => {
      s.turns.push({ id: uid(), role: 'claude', blocks })
      s.status = 'idle'
      const p = blocks.findLast((b) => b.t === 'p')
      this.notify(kind, p?.t === 'p' ? p.text.replaceAll('**', '') : '', id)
    }, ms)
  }
  /** Messages that wait for Claude go back into the message box, to be changed or dropped. */
  /** Takes back the messages that wait, for whoever asked: the message box here, or a phone. */
  async unqueue(id: string): Promise<string | undefined> {
    const s = this.get(id)
    if (!s?.waiting) return ''
    if (this.driver) return this.driver.takeBack(id)
    const text = (s.queued ?? []).join('\n')
    Object.assign(s, { queued: [], waiting: 0 })
    return text
  }
  async takeBack(id: string) {
    const s = this.get(id)
    if (!s?.waiting) return
    const text = await this.unqueue(id).catch((e) => { this.notify('failed', String(e), id); return undefined })
    if (text) this.drafts[id] = [text, this.drafts[id]].filter(Boolean).join('\n\n')
    else if (text === '') this.notify('note', `${s.agent ? 'Codex' : 'Claude'} already has that message.`, id)
  }
  stop(id: string) {
    if (this.driver) return this.driver.stop(id)
    const s = this.get(id)
    if (s) s.status = 'idle'
  }
  sendNow(id: string) {
    const s = this.get(id)
    if (!s?.waiting) return
    if (this.driver) return this.driver.sendNow(id)
    for (const text of s.queued ?? []) s.turns.push({ id: uid(), role: 'user', blocks: blocksOf(text) })
    Object.assign(s, { queued: [], waiting: 0 })
  }
  send(id: string, text: string, images: string[], now = false) {
    if (!this.get(id)?.cloud && this.ownMenu(id, text)) return
    if (this.driver) { if (this.peek) this.peek.pinned = false; this.driver.send(id, text, images, now); return }
    const s = this.get(id)!
    if (s.status === 'running' && !now) { s.queued = [...(s.queued ?? []), text]; s.waiting = s.queued.length; return }
    s.when = 'now'
    s.turns.push({ id: uid(), role: 'user', blocks: blocksOf(text), images })
    if (this.peek) this.peek.pinned = false
    this.reply(id, [{ t: 'p', text: 'This preview uses sample data, so no real reply comes back.' }], 'reply', 1800)
  }
  respond(id: string, reply: Reply) {
    const s = this.get(id)
    if (!s?.ask || Date.now() - (s.askedAt ?? 0) < 400) return
    if (s.ask.request) delete this.partial[s.ask.request]
    if (this.driver) return this.driver.respond(id, reply)
    s.ask = undefined
    this.reply(id, [{ t: 'p', text: 'answers' in reply ? `You chose ${Object.values(reply.answers).join(', ')}.` : 'mode' in reply ? 'I’ll start on the plan now.' : 'What should I change?' }], 'reply')
  }
  nextMode(id: string) {
    if (this.driver) return this.driver.nextMode(id)
    const s = this.get(id), all = ['manual', 'acceptEdits', 'plan', 'auto']
    if (s) s.mode = all[(all.indexOf(s.mode ?? 'manual') + 1) % all.length]
  }
  private lists = new Map<string, { at: number; list: Promise<any[]> }>()
  /** The list of skills has changed. */
  forgetSkills() { for (const k of this.lists.keys()) if (k.startsWith('c codex ')) this.lists.delete(k) }
  /** Kept for half a minute, so typing doesn't read the folder again and again. */
  private kept<T>(key: string, get: () => Promise<T[]>): Promise<T[]> {
    const was = this.lists.get(key)
    if (was && Date.now() - was.at < 30_000) return was.list
    const list = get().catch(() => [])
    this.lists.set(key, { at: Date.now(), list })
    return list
  }
  filesIn(folder: string) { return this.kept(`f ${folder}`, async () => this.driver?.files(folder) ?? ['README.md', 'docs/install.md', 'src/auth/refresh.ts', 'src/auth/session.ts', 'src/http/client.ts']) }
  addedIn(folder: string, agent?: Agent) { return this.kept(`c ${agent} ${folder}`, async () => this.driver?.added(folder, agent) ?? [{ name: '/release-notes', does: 'Draft notes from the last commits' }]) }
  answer(id: string, ask: Block, answer: 'once' | 'always' | 'denied') {
    if (ask.t !== 'ask') return
    // A second click must not answer the next request, which takes the place of this one.
    if (Date.now() - (this.get(id)?.askedAt ?? 0) < 400) return
    if (this.driver) return this.driver.answer(id, answer)
    ask.answer = answer
    if (answer === 'denied') this.reply(id, [{ t: 'p', text: 'I didn’t run the tests. What should I do instead?' }], 'reply')
    else this.reply(id, [
      { t: 'tool', name: 'Bash', arg: ask.command, result: '14 passed', output: 'Test Files  2 passed (2)\n     Tests  14 passed (14)' },
      { t: 'p', text: 'All 14 auth tests pass.' }], 'done')
  }

  // Verification
  draftVerify(source: string, excerpt: string) {
    this.verify = { source, excerpt, instruction: 'Try to disprove this before you agree with it:', claudeMd: false, memory: false, agent: this.otherAgent(source) }
  }
  /** Another maker's model has other blind spots, so it checks by default where both are there. */
  private otherAgent(source: string): Agent { return this.codex.on && !this.get(source)?.agent ? 'codex' : 'claude' }
  startVerify() {
    const v = this.verify
    if (!v) return
    const from = this.get(v.source)!
    const id = uid()
    const title = `Verify: ${from.title}`
    this.sessions.unshift({ id, title, ...(v.agent === 'codex' && { agent: v.agent, named: title }), folder: from.folder, when: 'now', status: 'running', source: v.source, fresh: true, run: 'off', modified: Date.now(), context: 0, awake: false, mb: 0, files: [],
      turns: this.driver ? [] : [{ id: uid(), role: 'user', blocks: [{ t: 'p', text: v.instruction }, { t: 'p', text: v.excerpt }] }] })
    const i = this.slotOf(v.source)
    if (i >= 0) this.at = i
    this.verify = null
    this.peek = null
    this.beside(session(id))
    if (this.driver) return this.driver.verify(id, v)
    this.reply(id, [{ t: 'p', text: '**Sample result.** The verifier’s findings appear here. It saw only the excerpt and your instruction.' }], 'reply', 1600)
  }
  /** Puts the finding in the original composer, so you can edit it before sending. */
  sendBack(id: string, text: string) {
    const to = this.get(id)?.source
    if (!to) return
    this.drafts[to] = `A separate session checked this and found:\n\n${text}`
    if (this.peek) this.openPeek(session(to), true)
    else this.show(to)
  }

  /** Review only: stands in for events that the CLI's hooks will send. */
  private step = 0
  simulate() {
    const docs = this.get('docs')!, csv = this.get('csv')!
    const events = [
      () => this.suggest(this.get('auth')!, [{ id: uid(), title: 'One refresh per session', prompt: 'Goal: keep one pending refresh per session instead of one for the whole process.', worktree: true, on: true }, { id: uid(), title: 'Tests for expired tokens', prompt: 'Goal: cover expired and rotated tokens.', model: 'haiku', worktree: true, on: true }]),
      () => { docs.status = 'idle'; docs.turns.push({ id: uid(), role: 'claude', blocks: [{ t: 'p', text: 'The guide is rewritten, and every link works.' }] }); this.notify('done', 'The guide is rewritten, and every link works.', 'docs') },
      () => { csv.turns.push({ id: uid(), role: 'claude', blocks: [{ t: 'p', text: 'The build failed because `worker.ts` isn’t in the bundle.' }] }); this.notify('failed', 'The build failed because worker.ts isn’t in the bundle.', 'csv') },
      () => { const l = this.limits[0]!; reading({ ...l, used: 85 }) },
    ]
    events[this.step++ % events.length]!()
  }
}
export const store = new Store()
/** The notices that the app gives. The preview has more. */
export const noticeKinds = Object.entries(noticeLabel).filter(([k]) => !('__TAURI_INTERNALS__' in globalThis) || k !== 'done')
