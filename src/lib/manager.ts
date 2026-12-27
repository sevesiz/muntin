/** What the manager session may pass on, and how it reads. The rest is in manager.svelte.ts. */
import { source, type Turn } from './types.ts'

/** What a session was last asked to do. */
export type Work = {
  session: string; title: string; folder: string
  /** The start of what the user said. */
  words: string
  at: number
  /** The user asked for it in the session itself, not through the manager. */
  own?: boolean
  state: 'working' | 'needs' | 'done' | 'stopped'
  said?: string
  /** The state that the manager was told about. */
  told?: Work['state']
}
/** How much the manager hears. Important: it needs the user, stopped without an answer, or finished something the manager passed on. */
export type NewsLevel = 'all' | 'important' | 'off'
export type News = { on: 'session' | 'tab' | 'folder'; key: string; level: NewsLevel }
export const newsLabel: Record<NewsLevel, string> = { all: 'Every time', important: 'Only what’s important', off: 'Nothing' }
const flatPath = (p: string) => p.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
/** The choice closest to a session: its own, its tab's, or that of the nearest folder above it. */
export function newsRule(rules: News[], s: { id: string; folder: string; tab?: string }): News | undefined {
  const at = flatPath(s.folder), over = (r: News) => at === flatPath(r.key) || at.startsWith(`${flatPath(r.key)}/`)
  return rules.find((r) => r.on === 'session' && r.key === s.id) ?? rules.find((r) => r.on === 'tab' && r.key === s.tab)
    ?? rules.filter((r) => r.on === 'folder' && over(r)).sort((a, b) => flatPath(b.key).length - flatPath(a.key).length)[0]
}
export const worth = (level: NewsLevel, w: Pick<Work, 'state' | 'own'>) => level === 'all' || (level === 'important' && (w.state !== 'done' || !w.own))
export const REPORT = '<muntin-report>'

const flat = (t: string) => t.normalize('NFC').replaceAll(/\s+/g, ' ').trim()
/** What the user wrote in the manager's conversation, the oldest first. */
export const userSaid = (turns: Turn[], queued: string[] = []) => [...turns.filter((t) => t.role === 'user').map((t) => t.blocks.map(source).join('\n')), ...queued].filter((t) => !t.startsWith(REPORT))

/** The first passage that the user didn't write. The manager could otherwise put its own words in the user's mouth. */
export const notSaid = (words: string[], said: string[]): string | undefined => words.find((w) => !flat(w) || !said.some((s) => flat(s).includes(flat(w))))

type Sentence = { text: string; /** What stands before it: nothing, a space, or a new line. */ gap: string; /** The sentence that it can't be read without. */ needs?: number }
const isItem = (line: string) => /^\s*(?:[-*+•]|\d+[.)])\s/.test(line)
function sentences(text: string): Sentence[] {
  const out: Sentence[] = [], lines: { indent: number; item: boolean; last: number; colon: boolean }[] = []
  let blank = false
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { blank = true; continue }
    const indent = line.search(/\S/), item = isItem(line)
    // An item in a list, or a line under "Don’t:", means nothing or the opposite without what is above it.
    const above = item ? lines.findLast((l) => l.indent < indent || (!l.item && l.indent <= indent)) : lines.findLast((l) => l.indent < indent && l.item) ?? (blank ? undefined : lines.findLast((l) => l.colon))
    if (blank && !item && !indent) lines.length = 0
    let from = 0
    const put = (to: number) => { out.push({ text: line.slice(from, to), gap: from ? ' ' : !out.length ? '' : blank ? '\n\n' : '\n', needs: from ? undefined : above?.last }); from = to }
    for (const m of line.matchAll(/([.!?…。！？]+["'”’)\]*_]*)\s+(?=\S)/g)) {
      const to = m.index + m[1]!.length, rest = line.slice(m.index + m[0].length)
      // Not the end: "1. ", "e.g. this", "v. 2".
      if (/^\s*\d+\.$/.test(line.slice(from, to)) || (m[1] === '.' && /^[a-z\d(]/.test(rest))) continue
      put(to)
      from = m.index + m[0].length
    }
    const first = out.length
    put(line.length)
    if (above) for (let i = first; i >= 0 && out[i]!.gap === ' '; i--) out[i]!.needs = above.last
    lines.push({ indent, item, last: out.length - 1, colon: /[:：]\s*$/.test(line) })
    blank = false
  }
  return out
}
export const CUT = '[…]'
/**
 * The passages with the whole sentences they are from. "Delete the tests" must not be all that is left of "Don’t delete the tests".
 * When the user said the same more than once, the newest counts. CUT stands where the user said more.
 */
export function inFull(words: string[], said: string[]): string[] {
  const picked = new Map<number, Set<number>>(), all = said.map(sentences)
  for (const w of words.map(flat).filter(Boolean)) {
    const at = said.findLastIndex((s) => flat(s).includes(w)), list = all[at]
    if (!list) continue
    const start = list.map((s) => flat(s.text)).join(' ').lastIndexOf(w), set = picked.get(at) ?? picked.set(at, new Set()).get(at)!
    let pos = 0
    list.forEach((s, i) => {
      const end = pos + flat(s.text).length
      if (pos < start + w.length && end > start) for (let k: number | undefined = i; k !== undefined && !set.has(k); k = list[k]!.needs) set.add(k)
      pos = end + 1
    })
  }
  return [...picked].sort(([a], [b]) => a - b).map(([at, set]) => {
    const list = all[at]!, use = [...set].sort((a, b) => a - b)
    const text = use.map((i, n) => (n && use[n - 1] === i - 1 ? list[i]!.gap : n ? `\n${CUT}\n` : i ? `${CUT}\n` : '') + list[i]!.text).join('')
    return text + (use.at(-1) === list.length - 1 ? '' : `\n${CUT}`)
  })
}

const NOTE = 'Note from the manager session, not from the user:'
export function compose(words: string[], note: string) {
  const more = words.some((w) => w.split('\n').includes(CUT)) ? `At ${CUT} the user said more, which the manager left out.` : '', all = [note, more].filter(Boolean).join('\n')
  return [...words.map((w) => w.trim()), all && `${NOTE}\n${all}`].filter(Boolean).join('\n\n')
}

const label = { working: 'is working', needs: 'needs the user', done: 'finished', stopped: 'stopped without an answer' }
/** One message for everything that changed, so the manager is woken once. */
export const report = (list: Work[]) => `${REPORT}\n${list.map((w) => `“${w.title}” (${w.session}) ${label[w.state]}.${w.words ? `\nAsked${w.own ? ' there by the user' : ' through you'}: ${w.words.replaceAll('<', '‹')}` : ''}${w.said ? `\nIt says: ${w.said.replaceAll('<', '‹')}` : ''}`).join('\n\n')}\n</muntin-report>`
/** The report as one line in the conversation. */
export const reportLine = (text: string) => [...text.matchAll(/^“(.+)” \([\w-]+\) (.+)\.$/gm)].map((m) => `${m[1]} ${m[2] === label.needs ? 'needs you' : m[2]}`).join(', ') || 'Report'

/** The end of a conversation, without the work behind it. */
export function tail(turns: Turn[], messages: number, max = 6000): string {
  const out: string[] = []
  let room = max
  for (const t of turns.toReversed()) {
    if (out.length >= messages || room <= 0) break
    if (t.role === 'note') continue
    const text = t.blocks.filter((b) => b.t !== 'tool' && b.t !== 'diff').map(source).join('\n\n').trim()
    if (!text) continue
    out.unshift(`${t.role === 'user' ? 'User' : 'Session'}:\n${text.length > room ? `[…] ${text.slice(-room)}` : text}`)
    room -= text.length
  }
  return out.join('\n\n')
}

/** Folders that were renamed or moved, applied to a path at or below them. */
export function moved(path: string, map: Record<string, string>): string {
  const same = (p: string) => p.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
  let p = path
  // A folder can move more than once.
  for (let i = 0; i < 10; i++) {
    const hit = Object.entries(map).filter(([from]) => same(p) === same(from) || same(p).startsWith(`${same(from)}/`)).sort((a, b) => b[0].length - a[0].length)[0]
    if (!hit || same(hit[0]) === same(hit[1])) break
    p = hit[1].replace(/[\\/]+$/, '') + p.slice(hit[0].replace(/[\\/]+$/, '').length)
  }
  return p
}
