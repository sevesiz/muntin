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
/** What the user wrote in the manager's conversation. */
export const userSaid = (turns: Turn[], queued: string[] = []) => [...turns.filter((t) => t.role === 'user').map((t) => t.blocks.map(source).join('\n')), ...queued].filter((t) => !t.startsWith(REPORT)).map(flat)

/** The first passage that the user didn't write. The manager could otherwise put its own words in the user's mouth. */
export const notSaid = (words: string[], said: string[]): string | undefined => words.find((w) => !flat(w) || !said.some((s) => s.includes(flat(w))))

const NOTE = 'Note from the manager session, not from the user:'
export const compose = (words: string[], note: string) => [...words.map((w) => w.trim()), note && `${NOTE}\n${note}`].filter(Boolean).join('\n\n')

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
