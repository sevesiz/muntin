/** Reads Claude Code's screens with tabs, a search box or settings, so that Muntin can draw them in its own way. Checked with 2.1.358. */

export type Item = {
  label: string; value: string; /** Lines under it. */ more: string; /** The heading it stands under. */ group: string
  mark: string; /** A box or a sign that Space changes. */ box: boolean; /** It leads to another screen. */ opens: boolean; pointed: boolean
}
export type Panel = {
  kind: 'panel'; title: string; tabs: string[]; tab: number
  /** What the search box says while it is empty. */ search: string | null; typed: string
  /** A line to type into, with its name. */ input: { label: string; typed: string } | null
  /** What the arrow keys change here, such as the effort. */ turn: string
  above: string[]; fields: [string, string][]; notes: string[]; /** A chart, line by line. */ art: string[]; items: Item[]; /** Lines that aren't on show. */ rest: number
}
export type Keys = [string, string][]
/** What a click in the window does. */
export type Doing = { do: 'pick'; item: Item; /** Which one, among lines with the same words. */ nth: number; /** Change its mark instead of opening it. */ mark?: boolean } | { do: 'turn'; to: 'left' | 'right' } | { do: 'tab'; to: number } | { do: 'find'; text: string } | { do: 'write'; text: string }

const cursor = /^(\s*)❯(?=\s)/, sign = /^(\s*)(\[[ x✔✓*]\]|[✔✓✘◯○●◉◐])\s+(?=\S)/u
const placeholder = /^(search\b.*…?|type to search…?)$/i, rule = /^\s*[─╌━]{5}/, source = /^\[[A-Z][\w ]*\]\s/
/** A line without its cursor and sign, and the column where its words begin. */
function part(l: string) {
  const t = l.replace(cursor, '$1 '), m = sign.exec(t), at = m ? m[0].length : t.search(/\S/)
  return { mark: m?.[2] ?? '', at, text: t.slice(Math.max(0, at)).trimEnd() }
}
/** A sign that the lines beside it lack: these screens need this reader, also when they have a plain list. */
export const signed = (lines: string[]) => lines.some((l) => sign.test(l.replace(cursor, '$1 ')))

/** Where the menu ends with its key hints. Something else can stand below them. */
export function untilKeys(lines: string[]): string[] {
  const at = lines.findLastIndex((l) => /^\s*\S+ to \w.*( · |$)/.test(l) && /\b(esc|enter) to /.test(l))
  return at < 0 ? lines : lines.slice(0, at + 1)
}

/** `lines` is the menu from its top border to its key hints, `marked` the tab that is highlighted. */
export function readPanel(lines: string[], marked = ''): Panel | null {
  const body = lines.filter((l, i) => i > 0 || !/^[▔─]/.test(l)), last = body.findLastIndex((l) => l.trim()), first = body.findIndex((l) => l.trim())
  if (last <= first) return null
  const head = body[first]!.trim().split(/\s{2,}/), rows = body.slice(first + 1, last), at = head.indexOf(marked, 1)
  const out: Panel = { kind: 'panel', title: head[0]!, tabs: at > 0 || head.length > 3 ? head.slice(1) : [], tab: at - 1, search: null, typed: '', input: null, turn: '', above: [], fields: [], notes: [], art: [], items: [], rest: 0 }
  if (!out.tabs.length) out.title = head.join(' ')
  const find = rows.findIndex((l) => /^\s*⌕/.test(l))
  if (find >= 0) {
    const t = rows[find]!.replace(/^\s*⌕\s?/, '').trim()
    if (placeholder.test(t)) out.search = t; else { out.search = 'Search'; out.typed = t }
    rows.splice(find, 1)
  }
  // Where a line in use further up keeps its cursor, the lowest one moves.
  const now = rows.findLastIndex((l) => cursor.test(l))
  if (now < 0) {
    const line = rows.findIndex((l) => /^\s*>(\s|$)/.test(l))
    if (line >= 0) {
      const name = rows.slice(0, line).findLastIndex((l) => l.trim())
      out.input = { label: name >= 0 ? rows[name]!.trim() : out.title, typed: rows[line]!.replace(/^\s*>\s?/, '').trim() }
      rows.splice(line, 1)
      if (name >= 0) rows.splice(name, 1)
    }
    // Also words in columns, which only their places hold together.
    if (rows.some((l) => /[░▒▓█▁-▇]|·{8}/.test(l)) || (!rows.some((l) => /:\s{2,}\S/.test(l)) && rows.filter((l) => /\S\s{3,}\S/.test(l)).length > 2)) {
      const from = rows.findIndex((l) => l.trim()), by = Math.min(...rows.filter((l) => l.trim()).map((l) => l.search(/\S/)))
      out.art = rows.slice(from).map((l) => l.slice(by).trimEnd())
      return out
    }
    let inField = false
    for (const l of rows) {
      const f = /^\s*(\p{L}[\p{L}\p{N} .()/-]*):\s{2,}(\S.*)$/u.exec(l), t = l.trim()
      if (rule.test(l)) continue
      if (f) { out.fields.push([f[1]!, f[2]!.trim()]); inField = true }
      else if (t && inField && l.search(/\S/) > 12) out.fields.at(-1)![1] += /[\\/]\S*$/.test(out.fields.at(-1)![1]) && !/^https?:/.test(t) ? t : ` ${t}`
      else { inField = false; if (t) (out.fields.length ? out.notes : out.above).push(t) }
    }
    return out
  }
  const lead = part(rows[now]!), boxed = lead.mark.startsWith('['), sources = rows.some((l) => source.test(part(l).text))
  let group = '', sample = false
  for (const [i, l] of rows.entries()) {
    if (rule.test(l)) { sample = !sample; continue }
    const more = /^\s*[↑↓]\s+(\d+) more/.exec(l), p = part(l)
    if (more) { out.rest += Number(more[1]); continue }
    if (!p.text || sample) continue
    const turn = /^(.*?)\s*←\/→ to adjust$/.exec(p.text)
    if (turn) { out.turn = turn[1]!; continue }
    const old = out.items.at(-1), fixed = i < now && cursor.test(l)
    if (old && (p.at > lead.at || (boxed && !p.mark && p.at >= lead.at) || /^Saved in /.test(p.text))) { old.more = `${old.more} ${p.text}`.trim(); continue }
    if (p.at !== lead.at || fixed || (boxed && !p.mark)) { (out.items.length ? out.notes : out.above).push(p.text.replace(/\s{2,}/g, ': ')); continue }
    const next = rows.slice(i + 1).find((x) => x.trim())
    if (sources && !source.test(p.text) && next && source.test(part(next).text)) { group = p.text.replace(/\s{2,}/g, ': '); continue }
    const [label, ...value] = p.text.replace(/^\d+\.\s+/, '').split(/\s{2,}/), v = value.join('  ')
    // The choice in use can have its sign behind it.
    out.items.push({ label: label!.replace(/ [✔✓]$/, ''), value: v.replace(/\s*›$/, ''), more: '', group, mark: p.mark || (/ [✔✓]$/.test(label!) ? '✔' : ''), box: boxed, opens: /›$/.test(p.text), pointed: i === now })
  }
  return out
}
/** Whether enough was understood to draw it. A list that can be walked through must have been found. */
export const drawable = (p: Panel, keys: Keys) => !!(p.items.length || p.input || p.art.length || ((p.fields.length || p.notes.length || p.above.length) && !keys.some(([k]) => k === '↑/↓')))

const code = { up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D', enter: '\r', space: ' ' }
const changed = 'Claude Code’s screen has changed. Close this window and open it again.'
/** Which one of the lines with the same words this is. */
export const nthOf = (items: Item[], item: Item) => items.filter((x) => same(x, item)).indexOf(item)
const same = (a: Item, b: Item) => a.label === b.label && a.group === b.group
/** Does with the keyboard what was clicked. `press` waits until the screen has changed, and says whether it did. */
export async function drive(read: () => { panel: Panel; keys: Keys } | null, press: (data: string, ms: number) => Promise<unknown>, what: Doing) {
  const need = () => { const now = read(); if (!now) throw changed; return now }
  const has = (key: string) => need().keys.some(([k]) => k === key)
  if (what.do === 'pick') {
    // From the tabs or the search box, the first press only leads to the list.
    if (has('↓')) await press(code.down, 400)
    for (let go = 0, stuck = 0; ; go++) {
      const { items } = need().panel, all = items.filter((x) => same(x, what.item)), to = items.indexOf(all[what.nth]!), at = items.findIndex((x) => x.pointed)
      if (to < 0 || at < 0 || go > 60) throw changed
      if (to === at) break
      await press((to > at ? code.down : code.up).repeat(Math.abs(to - at)), 700)
      stuck = need().panel.items.findIndex((x) => x.pointed) === at ? stuck + 1 : 0
      if (stuck > 2) throw changed
    }
    await press(what.mark || !has('enter') ? (has('space') ? code.space : code.enter) : code.enter, 1500)
  } else if (what.do === 'turn') {
    await press(code[what.to], 1200)
  } else if (what.do === 'tab') {
    if (!has('←/→')) { if (has('/')) await press('/', 400); for (let i = 0; i < 3 && !has('←/→'); i++) await press(code.up, 400) }
    for (let i = 0; i < 12; i++) {
      const { tab } = need().panel
      if (tab === what.to) return
      if (tab < 0) throw changed
      await press(what.to > tab ? code.right : code.left, 1200)
    }
    throw changed
  } else if (what.do === 'find') {
    if (has('/')) await press('/', 400)
    await press('\x7f'.repeat(need().panel.typed.length) + what.text, 800)
  } else {
    const was = need().panel.input?.typed ?? ''
    await press('\x7f'.repeat(was.length) + what.text, 800)
    await press(code.enter, 2500)
  }
}
