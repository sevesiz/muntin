/** The page's side: it asks the computer, and keeps what it was told. */
import { opener } from '../lib/opener'
import type { Found } from '../lib/links.svelte'
import { merge, type Overview, type Talk } from '../lib/phone'

export type Spot = { at: 'home' } | { at: 'manager' } | { at: 'session'; id: string } | { at: 'file'; session: string; name: string; pick: number; line?: number }
const parse = (hash: string): Spot => {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  if (q.has('file')) return { at: 'file', session: q.get('in') ?? '', name: q.get('file')!, pick: Number(q.get('pick')) || 0, line: Number(q.get('line')) || undefined }
  if (q.has('session')) return { at: 'session', id: q.get('session')! }
  return q.has('manager') ? { at: 'manager' } : { at: 'home' }
}
function kept(): Record<string, string> { try { return JSON.parse(sessionStorage.getItem('muntin.drafts') ?? '{}') } catch { return {} } }
type Choices = { picked: Record<number, string[]>; other: Record<number, string>; own: Record<number, boolean>; change: string }
export const SILENT = 'The computer doesn’t answer.'
const READS = 'This phone only reads. That can be changed on the computer, in Settings > Phone.'
/** A picture for a message. `name`: on the computer, once it is there. `src`: to show here, unless it was added elsewhere. */
export type Pic = { name?: string; src?: string; blob?: Blob }
class Link {
  overview = $state.raw<Overview | null>(null)
  /** `new`: this phone wasn't added, or was removed. `lost`: the computer doesn't answer. */
  state = $state<'opening' | 'on' | 'lost' | 'new'>('opening')
  spot = $state.raw<Spot>(parse(location.hash))
  said = $state('')
  now = $state(Date.now())
  talks = $state.raw<Record<string, Talk>>({})
  /** The code from the QR code. It leaves the address at once. */
  code = $state(new URLSearchParams(location.hash.slice(1)).get('pair') ?? '')
  /** This phone may reply and answer. The computer decides that, and checks it each time. */
  act = $state(false)
  /** Words that weren't sent yet, by session. */
  drafts = $state<Record<string, string>>(kept())
  /** Pictures that weren't sent yet, by session. A reload loses them. */
  pics = $state.raw<Record<string, Pic[]>>({})
  /** Those that were sent, in case the message comes back. */
  private sent = new Map<string, Pic>()
  private choices = new Map<string, Choices>()
  private n: number | undefined
  private turn = 0
  private wait?: AbortController

  constructor() {
    if (this.code) history.replaceState(null, '', '/')
    addEventListener('hashchange', () => { this.spot = parse(location.hash); this.hurry() })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.now = Date.now(); this.hurry() } })
    setInterval(() => (this.now = Date.now()), 20_000)
    if (!this.code) void this.follow()
  }
  get open() { const s = this.spot; return s.at === 'session' ? s.id : s.at === 'manager' ? (this.overview?.manager ?? '') : s.at === 'file' ? s.session : '' }
  go(q: Record<string, string>) { location.hash = new URLSearchParams(q).toString() }
  /** Without a page before it, such as after a reload, back leads home. */
  back() { if (history.length > 1) history.back(); else location.hash = '' }
  private hurry() { this.wait?.abort() }

  /** One question at a time, held open by the computer until there is something new. */
  private async follow() {
    const turn = ++this.turn
    while (turn === this.turn) {
      if (document.hidden) { await new Promise((r) => setTimeout(r, 500)); continue }
      this.wait = new AbortController()
      try {
        const q = new URLSearchParams({ open: this.open, ...(this.n !== undefined && { after: String(this.n) }) })
        const r = await fetch(`/api/state?${q}`, { signal: AbortSignal.any([this.wait.signal, AbortSignal.timeout(40_000)]) })
        if (r.status === 401) { this.state = 'new'; this.overview = null; this.talks = {}; return }
        if (r.status === 200) { const got = await r.json(); this.n = got.n; this.overview = got.state; this.act = !!got.act; this.now = Date.now() }
        else if (r.status !== 204) throw r.status
        if (this.overview) this.state = 'on'
      } catch (e) {
        if (this.wait.signal.aborted) continue
        this.state = 'lost'
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
  }
  /** `code`: typed in, where nothing was scanned. */
  async pair(name: string, code = this.code): Promise<boolean> {
    const r = await fetch('/api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name }) }).catch(() => null)
    if (!r) throw 'The computer doesn’t answer. Is Tailscale on?'
    this.code = ''
    if (!r.ok) { this.state = 'new'; return false }
    this.state = 'opening'
    void this.follow()
    return true
  }
  async ask<T>(what: string, q: Record<string, unknown>): Promise<T> {
    const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...q, what }) })
    if (r.status === 403) { this.act = false; throw READS }
    if (!r.ok) throw SILENT
    const a = await r.json()
    if (a?.error) throw a.error
    return a
  }
  /** What was chosen for a request so far. */
  chosen(request: string): Choices {
    const was = this.choices.get(request)
    if (was) return was
    const now: Choices = $state({ picked: {}, other: {}, own: {}, change: '' })
    this.choices.set(request, now)
    return now
  }
  forget(request: string) { this.choices.delete(request) }
  draft(id: string, text: string) { this.drafts[id] = text; try { sessionStorage.setItem('muntin.drafts', JSON.stringify(this.drafts)) } catch { /* Then a reload loses it. */ } }
  picture(id: string, list: Pic[]) { this.pics = { ...this.pics, [id]: list } }
  /** Puts the pictures of a message on the computer, and gives their names there. One that already is there isn't sent again. */
  async upload(list: Pic[]): Promise<string[]> {
    for (const p of list) {
      if (p.name) continue
      const r = await fetch('/api/picture', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: p.blob })
      if (r.status === 403) { this.act = false; throw READS }
      if (!r.ok) throw r.status === 422 ? await r.text() : SILENT
      p.name = (await r.json()).name as string
      this.sent.set(p.name, p)
      if (this.sent.size > 30) { const [name, old] = this.sent.entries().next().value!; this.sent.delete(name); if (old.src) URL.revokeObjectURL(old.src) }
    }
    return list.map((p) => p.name!)
  }
  again(names: string[]): Pic[] { return names.map((name) => this.sent.get(name) ?? { name }) }
  private asking = new Set<string>()
  /** Reads a conversation. What is already here stays, apart from the last exchange. */
  async read(id: string, count: number, earlier = false) {
    if (this.asking.has(id)) return
    this.asking.add(id)
    try {
      const old = this.talks[id], since = earlier ? undefined : old?.list.at(-1)?.id
      const t = await this.ask<Talk>('session', { session: id, count, since, earlier })
      this.talks = { ...this.talks, [id]: { ...t, list: merge(old?.list ?? [], t) } }
    } finally { this.asking.delete(id) }
  }
  say(text: string) { this.said = text; setTimeout(() => { if (this.said === text) this.said = '' }, 1600) }
}
export const link = new Link()
/** Names one request, so that it can be sent again without counting twice. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

export const fileUrl = (session: string, name: string, pick = 0, save = false) => `/api/file?${new URLSearchParams({ session, name, pick: String(pick), ...(save && { save: '1' }) })}`
Object.assign(opener, {
  link: (url) => { open(url, '_blank', 'noopener') },
  async find(session, names) { return (await link.ask<Found[][]>('find', { session, names })).map((list) => list.map((f, pick) => ({ ...f, pick }))) },
  open: (file, name, line) => link.go({ file: name, in: link.open, pick: String(file.pick ?? 0), ...(line && { line: String(line) }) }),
  picture: async (file, name) => fileUrl(link.open, name, file.pick),
  say: (text) => link.say(text),
} satisfies typeof opener)
