/** Notices when two sessions work on the same file. */
import { changed } from './exchange.ts'
import { isWork, type Turn } from './types.ts'

export type Editor = { id: string; folder: string; turns: Turn[] }
type Edit = { path: string; at: number }
const MINUTES = 60_000

/** The same file has the same key, however its path was written. */
export function fileKey(folder: string, path: string): string {
  const p = path.replaceAll('\\', '/')
  return (/^([a-z]:|\/|~)/i.test(p) ? p : `${folder.replaceAll('\\', '/').replace(/\/+$/, '')}/${p.replace(/^\.\//, '')}`).toLowerCase()
}

/** Files that a session changed since a moment, and when the message that did it was last added to. */
export function edits(e: Editor, since: number): Map<string, Edit> {
  const out = new Map<string, Edit>()
  for (let i = e.turns.length - 1; i >= 0; i--) {
    const t = e.turns[i]!, at = t.end ?? t.at ?? 0
    if (at < since) { if (at) break; continue }
    for (const f of changed(t.blocks.filter(isWork))) { const k = fileKey(e.folder, f.file); if (!out.has(k)) out.set(k, { path: f.file, at }) }
  }
  return out
}

export type Clash = { id: string; other: string; path: string }
/**
 * Pairs that changed one file within `minutes` of each other, the later one first. `said` keeps each from
 * being reported twice, and older pairs, such as those found when Muntin starts, are left alone.
 */
export function clashes(list: Editor[], now: number, said: Set<string>, minutes = 20): Clash[] {
  const by = new Map<string, { id: string; edit: Edit }[]>(), out: Clash[] = []
  for (const e of list) for (const [k, edit] of edits(e, now - (minutes + 2) * MINUTES)) {
    const all = by.get(k) ?? by.set(k, []).get(k)!, same = all.find((x) => x.id === e.id)
    if (!same) all.push({ id: e.id, edit }); else if (edit.at > same.edit.at) same.edit = edit
  }
  for (const [k, all] of by) {
    all.sort((a, b) => b.edit.at - a.edit.at)
    const [last, ...rest] = all
    for (const x of rest) {
      const key = [k, ...[last!.id, x.id].sort()].join('\n')
      if (now - last!.edit.at > 2 * MINUTES || last!.edit.at - x.edit.at > minutes * MINUTES || said.has(key)) continue
      said.add(key)
      out.push({ id: last!.id, other: x.id, path: last!.edit.path })
    }
  }
  return out
}
