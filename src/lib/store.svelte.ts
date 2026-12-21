import { grid, insertSlot, mainAndSide, moveSlot, place, removeSlot, shape, SLOTS, slotsOf, type Side, type Tree } from './layout'
import { sample } from './sample'
import { prefs, savePrefs } from './settings.svelte'
import { base, cellKey, monitorLabel, type Block, type Cell, type Driver, type FileCell, type MonitorKind, type Notice, type NoticeKind, type Session, type VerifyDraft } from './types'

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
const session = (id: string): Cell => ({ kind: 'session', id })

/** All UI state. In the desktop app a driver runs Claude Code; in a browser, timers here play sample replies. */
class Store {
  sessions = $state<Session[]>(sample())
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
  peek = $state<null | { cell: Cell; pinned: boolean; from?: DOMRect }>(null)
  switcher = $state<null | 'replace' | 'split'>(null)
  settings = $state<null | string>(null)
  log = $state(false)
  verify = $state<VerifyDraft | null>(null)
  raw = $state<Record<string, boolean>>({})
  drafts = $state<Record<string, string>>({})
  notices = $state<Notice[]>([
    { id: 'n1', kind: 'needs', session: 'auth', text: 'npm test -- src/auth', at: ago(1), read: false },
    { id: 'n2', kind: 'conflict', session: 'retry', text: 'src/http/client.ts was also changed by “Cache dependencies in CI”', at: ago(3), read: false },
    { id: 'n3', kind: 'reply', session: 'check', text: 'Partly true, with a serious bug.', at: ago(2), read: false },
    { id: 'n4', kind: 'done', session: 'ci', text: 'The cache key now uses the lockfile hash.', at: ago(38), read: true },
  ])
  toasts = $state<string[]>([])
  usage = $state<{ fiveHour: number | null; fiveHourReset: string; week: number | null; weekReset: string }>({ fiveHour: 62, fiveHourReset: 'today 14:20', week: 41, weekReset: 'Friday 09:00' })
  driver = $state.raw<Driver | null>(null)
  ready = $state(true)

  slots = $derived(slotsOf(this.tree))
  shown = $derived(this.slots.map((i) => this.cells[i] ?? null))
  /** The preset that the layout still looks like, if any. */
  layout = $derived((Object.keys(layouts) as LayoutName[]).find((k) => shape(layouts[k].tree) === shape(this.tree)))
  current = $derived.by((): Session | undefined => {
    const c = this.peek?.cell ?? this.cells[this.at]
    const id = c?.kind === 'session' ? c.id : this.shown.find((x) => x?.kind === 'session')
    return this.sessions.find((s) => s.id === (typeof id === 'string' ? id : id?.kind === 'session' ? id.id : '')) 
  })
  unread = $derived(this.notices.filter((n) => !n.read).length)

  /** Clears the sample data and hands control to Claude Code. */
  goLive(driver: Driver) {
    this.driver = driver
    this.ready = false
    this.sessions = []
    this.cells = Array(SLOTS).fill(null)
    this.notices = []
    this.usage = { fiveHour: null, fiveHourReset: '', week: null, weekReset: '' }
  }

  get = (id: string) => this.sessions.find((s) => s.id === id)
  noticesFor = (id: string) => this.notices.filter((n) => !n.read && n.session === id)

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
  setLayout(name: LayoutName) { this.arrange(layouts[name].tree) }
  /** Opens several sessions, on their own or next to what is already open. */
  openMany(ids: string[], keep: boolean) {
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
  /** Shows a cell in an empty pane, or splits the focused one. */
  beside(cell: Cell) {
    const here = this.slotOf(cellKey(cell))
    if (here >= 0) { this.at = here; return }
    let slot = this.slots.find((i) => !this.cells[i]) ?? -1
    if (slot < 0) {
      const off = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !this.slots.includes(i))
      const free = off.find((i) => { const c = this.cells[i]; return !c || cellKey(c) === cellKey(cell) }) ?? off[0]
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
    if (old?.kind === 'file') { if (path) old.path = path; old.pick = !path; this.peek = null; this.beside(old); return }
    this.peek = null
    this.beside(cell)
  }
  setPath(cell: FileCell, path: string) { cell.path = path; cell.pick = false }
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
    this.peek = null
    this.tree = w.tree
    this.cells = Array.from({ length: SLOTS }, (_, i) => { const c = w.cells[i] ?? null; return c?.kind === 'session' && !this.get(c.id) ? null : c })
    this.at = this.slots[0]!
  }
  show(id: string, mode: 'replace' | 'split' = 'split') {
    this.switcher = null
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
  openPeek(cell: Cell, pinned: boolean, from?: DOMRect) {
    this.peek = { cell, pinned, from }
    if (cell.kind === 'session') this.markRead(cell.id)
  }
  toggleTerminal(id = this.current?.id) {
    if (!id) return
    if (this.driver) this.driver.terminal(id)
    else this.raw[id] = !this.raw[id]
  }
  openMonitor(view: Exclude<MonitorKind, 'command'>) { this.openPeek({ kind: 'monitor', view }, true) }

  // Notices
  watching = (id: string) => {
    if (this.driver && !document.hasFocus()) return false
    if (this.peek) return this.peek.cell.kind === 'session' && this.peek.cell.id === id
    const c = this.cells[this.at]
    const r = place(this.tree).panes.find((p) => p.slot === this.at)
    return !!r && r.w * this.area.w >= 430 && r.h * this.area.h >= 340 && c?.kind === 'session' && c.id === id
  }
  notify(kind: NoticeKind, text: string, id?: string) {
    const seen = !!id && this.watching(id)
    const n: Notice = { id: uid(), kind, session: id, text, at: new Date(), read: seen }
    this.notices.unshift(n)
    if (seen || !prefs.popups[kind]) return
    if (!document.hasFocus()) this.driver?.attention(kind === 'needs')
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
    if (n.session) {
      const i = this.slotOf(n.session)
      if (i >= 0) this.at = i
      if (this.slots.length === 1 && i >= 0) this.markRead(n.session)
      else this.openPeek(session(n.session), true)
    } else this.openMonitor('usage')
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
  send(id: string, text: string, images: string[]) {
    if (this.driver) { if (this.peek) this.peek.pinned = false; this.driver.send(id, text, images); return }
    const s = this.get(id)!
    s.when = 'now'
    s.turns.push({ id: uid(), role: 'user', blocks: text ? [{ t: 'p', text }] : [], images })
    if (this.peek) this.peek.pinned = false
    this.reply(id, [{ t: 'p', text: 'This preview uses sample data, so no real reply comes back.' }], 'reply', 1800)
  }
  answer(id: string, ask: Block, answer: 'once' | 'always' | 'denied') {
    if (ask.t !== 'ask') return
    if (this.driver) return this.driver.answer(id, answer)
    ask.answer = answer
    if (answer === 'denied') this.reply(id, [{ t: 'p', text: 'I didn’t run the tests. What should I do instead?' }], 'reply')
    else this.reply(id, [
      { t: 'tool', name: 'Bash', arg: ask.command, result: '14 passed', output: 'Test Files  2 passed (2)\n     Tests  14 passed (14)' },
      { t: 'p', text: 'All 14 auth tests pass.' }], 'done')
  }

  // Verification
  draftVerify(source: string, excerpt: string) {
    this.verify = { source, excerpt, instruction: 'Try to disprove this before you agree with it:', claudeMd: false, memory: false }
  }
  startVerify() {
    const v = this.verify
    if (!v) return
    const from = this.get(v.source)!
    const id = uid()
    this.sessions.unshift({ id, title: `Verify: ${from.title}`, folder: from.folder, when: 'now', status: 'running', source: v.source, fresh: true, run: 'off', modified: Date.now(), context: 0, awake: false, mb: 0, files: [],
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
      () => { docs.status = 'idle'; docs.turns.push({ id: uid(), role: 'claude', blocks: [{ t: 'p', text: 'The guide is rewritten, and every link works.' }] }); this.notify('done', 'The guide is rewritten, and every link works.', 'docs') },
      () => { csv.turns.push({ id: uid(), role: 'claude', blocks: [{ t: 'p', text: 'The build failed because `worker.ts` isn’t in the bundle.' }] }); this.notify('failed', 'The build failed because worker.ts isn’t in the bundle.', 'csv') },
      () => { this.usage.fiveHour = 85; this.notify('limit', '85% of the 5-hour limit is used. It resets today at 14:20.') },
    ]
    events[this.step++ % events.length]!()
  }
}
export const store = new Store()
