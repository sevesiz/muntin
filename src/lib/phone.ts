/** What the phone is shown. The window makes it from its sessions, and the page on the phone draws it. */
import { apart, attached, exchanges, type Exchange } from './exchange.ts'
import { source, type Block, type Reply, type Session, type Turn } from './types.ts'

export type State = 'needs' | 'working' | 'done'
/** What a session waits for. */
export type Want = {
  kind: 'command' | 'question' | 'plan' | 'other'; text: string
  /** An answer names it, so that it can't reach another request that took its place. */ request: string
  /** All of what is asked. The overview has only `text`. */ blocks?: Block[]
  /** Why it can't be answered from the phone: more than fits there, or it needs the computer's screen. */ only?: 'long' | 'here'
}
export type Row = {
  id: string; name: string; tabs: string[]; codex?: true; place: string; state: State
  /** Since when it waits or works, or when it was done. */ at?: number
  /** The last words of the agent, what it does now, and what it was asked. */ last: string; now: string; asked: string
  want?: Want
  /** Changes with the conversation. */ v: string
}
/** `tabs`: as on the computer, with their sessions in the order of the panes. `at`: the one that is open there. */
export type Overview = { computer: string; palette: string; tabs: { id: string; name: string; ids: string[] }[]; at: string; rows: Row[]; manager: string }
export type Talk = { name: string; place: string; codex: boolean; live: boolean; more: boolean; want?: Want; /** Sent, but not read yet. */ queued?: string[]; /** Those can still be hurried or taken back. */ waits?: boolean; /** It can be stopped from here. */ stops?: true; v: string; list: Exchange[]; /** The list replaces what follows this exchange, and the exchange itself. */ since?: string }

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** More than this isn't read on a phone. */
const MOST = 60_000
/** Only the sample data has them in the conversation itself. */
const asks = (s: Session) => s.ask?.blocks ?? s.turns.at(-1)?.blocks.filter((b) => (b.t === 'ask' && !b.answer) || b.t === 'question' || b.t === 'plan') ?? []
export function wantOf(s: Session, whole = false): Want | undefined {
  if (s.status !== 'waiting') return
  const blocks = asks(s), request = s.ask?.request ?? '', size = whole ? JSON.stringify(blocks).length : 0
  const want = (kind: Want['kind'], text: string, here?: boolean): Want => ({ kind, text: clip(text, 300), request, ...(whole && size <= MOST && { blocks }), ...(here ? { only: 'here' } : size > MOST ? { only: 'long' } : {}) })
  for (const b of blocks.toReversed()) {
    if (b.t === 'ask' && !b.answer) return want('command', b.command, b.here)
    if (b.t === 'question') return want('question', b.questions.map((q) => q.question).join('\n'))
    if (b.t === 'plan') return want('plan', b.text)
  }
  return { kind: 'other', text: s.blocked ?? 'It waits for a choice.', request }
}
/** What an answer from the phone means. It throws when it doesn't fit what is asked now. */
export function replyOf(s: Session, q: Record<string, unknown>): { allow: boolean; block: Block } | Reply {
  const w = wantOf(s, true)
  if (!w || w.request !== q.request) throw 'This was already answered.'
  if (w.only || w.kind === 'other') throw 'Answer this one on the computer.'
  const block = asks(s).findLast((b) => b.t === 'ask' || b.t === 'question' || b.t === 'plan')
  if (block?.t === 'ask' && typeof q.allow === 'boolean') return { allow: q.allow, block }
  if (block?.t === 'question' && q.no === true) return { no: NO_ANSWER }
  if (block?.t === 'question' && q.answers && typeof q.answers === 'object') {
    const given = q.answers as Record<string, unknown>
    return { answers: Object.fromEntries(block.questions.map((x) => { const a = given[x.question]; if (typeof a !== 'string' || (!a && !x.optional)) throw 'A question is still open.'; return [x.question, a] })) }
  }
  // Auto mode would run commands that nobody sees, so it is chosen on the computer.
  if (block?.t === 'plan' && (q.mode === 'default' || q.mode === 'acceptEdits')) return { mode: q.mode }
  if (block?.t === 'plan' && typeof q.change === 'string') return { no: keepPlanning(q.change) }
  throw 'This answer doesn’t fit.'
}
export const NO_ANSWER = 'The user chose not to answer. Ask in another way, or wait for their next message.'
export const keepPlanning = (change: string) => (change.trim() ? `The user wants changes to the plan before you start: ${change.trim()}` : 'The user wants to keep planning. Ask what to change.')

/** Differs when anything on the page of a session would. */
export function version(s: Session): string {
  const t = s.turns.at(-1), b = t?.blocks.at(-1)
  return [s.turns.length, t?.id ?? '', t?.blocks.length ?? 0, t?.end ?? 0, b ? source(b).length : 0, b?.t === 'tool' ? b.result : '', s.status, s.ask?.request ?? '', s.queued?.length ?? 0, s.waiting ?? 0].join('.')
}

const words = (t?: Turn) => { const m = apart(t?.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n') ?? ''); return m.text || attached(m.pictures.length) }
export function rowOf(s: Session, tabs: string[], busy: boolean, said: { last: string; now: string }): Row {
  const want = wantOf(s), state: State = want ? 'needs' : busy ? 'working' : 'done'
  const ask = s.turns.findLast((t) => t.role === 'user'), end = s.turns.findLast((t) => t.role === 'claude')
  return {
    id: s.id, name: s.title || folderName(s.folder), tabs, ...(s.agent && { codex: true as const }), place: folderName(s.folder), state,
    at: state === 'needs' ? s.askedAt : state === 'working' ? ask?.at : (end?.end ?? s.used),
    last: clip(said.last, 320), now: clip(said.now, 160), asked: clip(words(ask), 400), want, v: version(s),
  }
}
const order: Record<State, number> = { needs: 0, working: 1, done: 2 }
export const sorted = (rows: Row[]) => rows.toSorted((a, b) => order[a.state] - order[b.state] || (b.at ?? 0) - (a.at ?? 0))

/** Pictures stay on the computer until the phone asks for one. In their place is a number. */
function light(t: Turn): Turn {
  const blocks = t.blocks.map((b, i): Block => {
    if (b.t === 'tool') return { ...b, output: b.output && clip(b.output, 4000), images: b.images?.map((_, n) => `${i}.${n}`) }
    if (b.t === 'diff' && b.lines.length > 300) return { ...b, lines: [...b.lines.slice(0, 300), [' ', `… ${b.lines.length - 300} more lines`]] }
    if (b.t === 'p' && b.text.length > 60_000) return { ...b, text: clip(b.text, 60_000) }
    return b.t === 'unknown' ? { ...b, text: clip(b.text, 1000) } : b
  })
  return { id: t.id, role: t.role, blocks, images: t.images?.map((_, n) => `u.${n}`), at: t.at, end: t.end, compact: t.compact }
}
/** The address of a picture that `light` took out. */
export function pictureOf(s: Session, turn: string, ref: string): string | undefined {
  const t = s.turns.find((x) => x.id === turn), [at, n] = ref.split('.'), b = t?.blocks[Number(at)]
  return at === 'u' ? t?.images?.[Number(n)] : b?.t === 'tool' ? b.images?.[Number(n)] : undefined
}
/** The last `count` questions with their answers, or only those from `since` on. */
export function talkOf(s: Session, busy: boolean, count: number, since?: string): Talk {
  const all = exchanges(s.turns), shown = all.slice(-count), at = since ? shown.findIndex((e) => e.id === since) : -1
  return {
    name: s.title || folderName(s.folder), place: s.folder, codex: !!s.agent, live: busy, more: all.length > shown.length || !!s.more, want: wantOf(s, true), ...(s.queued?.length && { queued: s.queued.map((t) => { const m = apart(t); return clip([m.text, attached(m.pictures.length)].filter(Boolean).join('\n'), 2000) }), waits: !!s.waiting }), ...(s.status === 'running' && !s.cloud && { stops: true as const }), v: version(s),
    ...(at >= 0 && { since }), list: shown.slice(Math.max(0, at)).map((e) => ({ id: e.id, ask: e.ask && light(e.ask), rest: e.rest.map(light) })),
  }
}
/** Puts an answer with `since` into what the phone already has. */
export function merge(old: Exchange[], t: Pick<Talk, 'list' | 'since'>): Exchange[] {
  const at = t.since ? old.findIndex((e) => e.id === t.since) : -1
  return at < 0 ? t.list : [...old.slice(0, at), ...t.list]
}

/** Whether a conversation names a file. The phone gets no others. */
export function mentions(s: Session, name: string): boolean {
  const n = name.replaceAll('\\', '/').toLowerCase()
  if (n.length < 3) return false
  // The whole name: "env" isn't named by "environment".
  const has = (t?: string) => {
    if (!t) return false
    const text = t.replaceAll('\\', '/').toLowerCase()
    for (let i = text.indexOf(n); i >= 0; i = text.indexOf(n, i + 1)) if (!/[\p{L}\d_.-]$/u.test(text.slice(Math.max(0, i - 2), i)) && !/^(\.?[a-z\d_]|-)/.test(text.slice(i + n.length, i + n.length + 2))) return true
    return false
  }
  return s.files.some(has) || s.turns.some((t) => t.blocks.some((b) => has(source(b)) || (b.t === 'diff' && has(b.file)) || (b.t === 'tool' && has(b.output)) || (b.t === 'sent' && b.files.some(has))))
}

/** What a phone is told of a notice, if it still holds. No words of the conversation: they would be on a locked screen. */
export function alertOf(s: Session, kind: 'needs' | 'reply', request?: string): { title: string; body: string; needs: boolean } | undefined {
  const title = clip(s.title || folderName(s.folder), 80), says = { command: 'Asks for permission.', question: 'Has a question for you.', plan: 'Has a plan for you to approve.', other: 'Waits for you at the computer.' }
  if (kind === 'reply') return s.status === 'idle' && !s.queued?.length ? { title, body: 'Is done.', needs: false } : undefined
  const w = wantOf(s)
  if (!w || (request && ![s.ask, ...(s.asks ?? [])].some((a) => a?.request === request))) return
  return { title, body: says[w.kind], needs: true }
}

/** How long ago, in one short word. */
export function ago(at: number | undefined, now: number): string {
  if (!at) return ''
  const m = Math.floor((now - at) / 60_000)
  return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`
}
