/** Reads the menus that Claude Code draws in its terminal, so Muntin can show them as its own. Checked with 2.1.354. */
import { drawable, readPanel, signed, untilKeys, type Keys, type Panel } from './panel.ts'

export type Server = { name: string; mark: string; info: string; group: string }
export type Screen =
  | { kind: 'servers'; servers: Server[]; total: number }
  | { kind: 'options'; title: string; fields: [string, string][]; notes: string[]; options: string[]; at: number; /** A QR code. */ art: string[] }
  | { kind: 'text'; title: string; lines: string[] }

/** A screen with what else its keys do, such as ['esc', 'close']. */
export type Look = { screen: Screen | Panel; keys: Keys; /** It takes typing, or marks more than one line. */ odd: boolean }

const cursor = /^\s*❯\s/
const bare = (l: string) => l.replace(cursor, '').trim()
/** `lines` is the menu from its top border to its key hints. */
export function readMenu(lines: string[]): Screen | null {
  const body = lines.filter((l, i) => i > 0 || !/^[▔─]/.test(l)), last = body.findLastIndex((l) => l.trim())
  if (last < 1) return null
  // The lowest line holds the key hints.
  const rows = body.slice(0, last), first = rows.findIndex((l) => l.trim())
  if (first < 0) return null
  const title = rows[first]!.trim(), rest = rows.slice(first + 1)
  if (/^(Manage )?MCP servers$/i.test(title)) return servers(rest)
  const at = rest.findIndex((l) => cursor.test(l))
  if (at < 0) return { kind: 'text', title, lines: dedent(rest) }
  // Options stand together. A gap ends them on both sides.
  let from = at, to = at
  const indent = (l: string) => l.replace('❯', ' ').search(/\S/)
  const same = (l: string | undefined) => !!l?.trim() && indent(l) === indent(rest[at]!)
  // Text above the list can touch it. Only numbered lists, or a cursor that has moved, go further up.
  const number = (l: string | undefined) => /^\d+\.\s/.test(bare(l ?? ''))
  while (from > 0 && same(rest[from - 1]) && number(rest[from - 1])) from--
  while (to + 1 < rest.length && same(rest[to + 1]) && !/^\s*[⚠↑↓]/.test(rest[to + 1]!)) to++
  const fields: [string, string][] = [], notes: string[] = [], block = /[▀▄█]{3}/, art = rest.filter((l) => block.test(l))
  let inField = false
  for (const l of [...rest.slice(0, from), ...rest.slice(to + 1)]) {
    if (block.test(l)) continue
    const f = /^\s*([A-Z][\w .-]*):\s{2,}(\S.*)$/.exec(l), t = l.trim()
    if (f) { fields.push([f[1]!, f[2]!.trim()]); inField = true }
    else if (t && inField && l.search(/\S/) > 12) fields.at(-1)![1] += /[\\/]\S*$/.test(fields.at(-1)![1]) ? t : ` ${t}`
    else { inField = false; if (t) notes.push(t) }
  }
  return { kind: 'options', title, fields, notes, options: rest.slice(from, to + 1).map((l) => bare(l).replace(/^\d+\.\s+/, '')), at: at - from, art: dedent(art) }
}

/** Without the margin that all lines share, and without empty lines around them. */
function dedent(rows: string[]): string[] {
  const from = rows.findIndex((l) => l.trim()), list = rows.slice(from < 0 ? rows.length : from, rows.findLastIndex((l) => l.trim()) + 1).map((l) => l.trimEnd())
  const by = Math.min(...list.filter(Boolean).map((l) => l.search(/\S/)))
  return list.map((l) => l.slice(by))
}
export function readLook(all: string[], marked = ''): Look | null {
  const lines = untilKeys(all)
  const screen = readMenu(lines), last = lines.findLast((l) => l.trim()) ?? ''
  if (!screen) return null
  const keys = last.split('·').flatMap((x): [string, string][] => { const m = /^\s*(\S+) to (.+?)\s*$/.exec(x); return m ? [[m[1]!, m[2]!]] : [] })
  const look: Look = { screen, keys, odd: lines.some((l) => /^\s*[>⌕](\s|$)/.test(l)) || lines.filter((l) => cursor.test(l)).length > 1 }
  if (screen.kind === 'servers' || (fits(look) && !marked && !signed(lines) && !lines.some((l) => /←\/→ to adjust$/.test(l.trim()) && l !== lines.at(-1)))) return look
  const panel = readPanel(lines, marked)
  return panel && drawable(panel, keys) ? { screen: panel, keys, odd: false } : look
}
/** Whether a window with buttons can stand in for this screen. */
export function fits({ screen, keys, odd }: Look): boolean {
  if (screen.kind === 'panel') return true
  if (odd || screen.kind === 'servers' || keys.some(([k]) => k === 'space' || k === '/')) return false
  // One choice among lines that were read as text means that the list wasn't understood.
  if (screen.kind === 'text') return !keys.some(([k, does]) => k === '↑/↓' && does === 'navigate')
  return screen.options.length > 1 || !keys.some(([k]) => k === '↑/↓')
}

function servers(rows: string[]): Screen {
  const list: Server[] = []
  let group = '', total = 0
  for (const l of rows) {
    const t = bare(l), n = /^(\d+) servers?\b/.exec(t), s = /^([^\p{L}\p{N}\s(@/]) (\S.*?)(?:\s{2,}(\S.*))?$/u.exec(t)
    if (n) total = Number(n[1])
    else if (/\bMCPs\b/.test(t)) group = t.replace(/\s*\(.*/, '')
    else if (s && !/^[↑↓]/.test(t)) list.push({ mark: s[1]!, name: s[2]!, info: s[3] ?? '', group })
  }
  return { kind: 'servers', servers: list, total: Math.max(total, list.length) }
}

/** The line the cursor is on, without the cursor. */
export const pointed = (lines: string[]) => { const l = lines.find((x) => cursor.test(x)); return l === undefined ? undefined : bare(l) }
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Whether a line of the rewind menu, which may be cut short, stands for this message. */
export function standsFor(line: string, message: string): boolean {
  const l = flat(line), m = flat(message)
  return l.endsWith('…') ? l.length > 1 && m.startsWith(l.slice(0, -1).trimEnd()) : l === m
}
