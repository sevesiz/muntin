/** Reads the rewind menu that Claude Code draws in its terminal: nothing else tells what can be restored. Other commands ask Claude Code itself, see `claude.ts`. Checked with 2.1.358. */
export type Choices = { title: string; notes: string[]; options: string[] }

const cursor = /^\s*❯\s/
const bare = (l: string) => l.replace(cursor, '').trim()
/** `lines` is the menu from its top border to its key hints. */
export function readMenu(lines: string[]): Choices | null {
  const body = lines.filter((l, i) => i > 0 || !/^[▔─]/.test(l)), last = body.findLastIndex((l) => l.trim())
  if (last < 1) return null
  // The lowest line holds the key hints.
  const rows = body.slice(0, last), first = rows.findIndex((l) => l.trim())
  if (first < 0) return null
  const title = rows[first]!.trim(), rest = rows.slice(first + 1), at = rest.findIndex((l) => cursor.test(l))
  if (at < 0) return { title, notes: rest.map((l) => l.trim()).filter(Boolean), options: [] }
  // Options stand together. A gap ends them on both sides.
  let from = at, to = at
  const indent = (l: string) => l.replace('❯', ' ').search(/\S/)
  const same = (l: string | undefined) => !!l?.trim() && indent(l) === indent(rest[at]!)
  // Text above the list can touch it. Only numbered lists, or a cursor that has moved, go further up.
  const number = (l: string | undefined) => /^\d+\.\s/.test(bare(l ?? ''))
  while (from > 0 && same(rest[from - 1]) && number(rest[from - 1])) from--
  while (to + 1 < rest.length && same(rest[to + 1]) && !/^\s*[⚠↑↓]/.test(rest[to + 1]!)) to++
  return { title, notes: [...rest.slice(0, from), ...rest.slice(to + 1)].map((l) => l.trim()).filter(Boolean), options: rest.slice(from, to + 1).map((l) => bare(l).replace(/^\d+\.\s+/, '')) }
}

/** The line the cursor is on, without the cursor. */
export const pointed = (lines: string[]) => { const l = lines.find((x) => cursor.test(x)); return l === undefined ? undefined : bare(l) }
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Whether a line of the rewind menu, which may be cut short, stands for this message. */
export function standsFor(line: string, message: string): boolean {
  const l = flat(line), m = flat(message)
  return l.endsWith('…') ? l.length > 1 && m.startsWith(l.slice(0, -1).trimEnd()) : l === m
}
