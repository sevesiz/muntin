/** The layout: a tree of splits whose leaves are slot numbers. Positions are fractions of the window. */
export type Split = { dir: 'row' | 'col'; size: number[]; kids: Tree[] }
export type Tree = number | Split
export type Side = 'left' | 'right' | 'top' | 'bottom'
export type Rect = { slot: number; x: number; y: number; w: number; h: number }
/** The border after kid `i` of the split at `path`. It can move between `lo` and `hi`. */
export type Line = { path: number[]; i: number; dir: 'row' | 'col'; at: number; from: number; to: number; lo: number; hi: number }

export const SLOTS = 16
const split = (dir: 'row' | 'col', kids: Tree[], size = kids.map(() => 1 / kids.length)): Tree => (kids.length === 1 ? kids[0]! : { dir, size, kids })

/** `n` panes in rows as even as they can be. */
export function grid(n: number, cols = Math.ceil(Math.sqrt(n))): Tree {
  const rows = Math.ceil(n / cols)
  let slot = 0
  return split('col', Array.from({ length: rows }, (_, r) => split('row', Array.from({ length: Math.floor(n / rows) + (r < n % rows ? 1 : 0) }, () => slot++))))
}
export const mainAndSide = (): Tree => split('row', [0, split('col', [1, 2, 3])], [0.65, 0.35])

export const slotsOf = (t: Tree): number[] => (typeof t === 'number' ? [t] : t.kids.flatMap(slotsOf))
/** Two layouts with the same shape differ only in sizes and in what they show. */
export const shape = (t: Tree): string => (typeof t === 'number' ? '.' : `${t.dir[0]}(${t.kids.map(shape).join('')})`)

export function place(t: Tree) {
  const panes: Rect[] = [], lines: Line[] = []
  const walk = (t: Tree, x: number, y: number, w: number, h: number, path: number[]) => {
    if (typeof t === 'number') { panes.push({ slot: t, x, y, w, h }); return }
    const row = t.dir === 'row'
    let at = row ? x : y
    t.kids.forEach((k, i) => {
      const len = t.size[i]! * (row ? w : h)
      if (row) walk(k, at, y, len, h, [...path, i]); else walk(k, x, at, w, len, [...path, i])
      if (i < t.kids.length - 1) lines.push({ path, i, dir: t.dir, at: at + len, from: row ? y : x, to: row ? y + h : x + w, lo: at, hi: at + len + t.size[i + 1]! * (row ? w : h) })
      at += len
    })
  }
  walk(t, 0, 0, 1, 1, [])
  return { panes, lines }
}

const at = (t: Tree, path: number[], change: (s: Split) => Tree): Tree => {
  if (typeof t === 'number') return t
  if (!path.length) return change(t)
  return { ...t, kids: t.kids.map((k, i) => (i === path[0] ? at(k, path.slice(1), change) : k)) }
}
/** Moves borders to one position, as far as every pane beside them keeps its minimum size. */
export function moveLines(t: Tree, lines: Line[], to: number, min: number): Tree {
  const lo = Math.max(...lines.map((l) => l.lo)) + min, hi = Math.min(...lines.map((l) => l.hi)) - min
  if (lo > hi) return t
  const pos = Math.min(hi, Math.max(lo, to))
  return lines.reduce((t, l) => at(t, l.path, (s) => {
    const size = [...s.size], pair = size[l.i]! + size[l.i + 1]!
    size[l.i] = (pair * (pos - l.lo)) / (l.hi - l.lo)
    size[l.i + 1] = pair - size[l.i]!
    return { ...s, size }
  }), t)
}
export const even = (t: Tree, path: number[]): Tree => at(t, path, (s) => ({ ...s, size: s.kids.map(() => 1 / s.kids.length) }))

/** Joins splits that run the same way, so their borders are siblings. */
function tidy(t: Tree): Tree {
  if (typeof t === 'number') return t
  const kids: Tree[] = [], size: number[] = []
  t.kids.forEach((k, i) => {
    const c = tidy(k)
    if (typeof c !== 'number' && c.dir === t.dir) c.kids.forEach((g, j) => { kids.push(g); size.push(t.size[i]! * c.size[j]!) })
    else { kids.push(c); size.push(t.size[i]!) }
  })
  const sum = size.reduce((a, b) => a + b, 0)
  return split(t.dir, kids, size.map((s) => s / sum))
}
export function removeSlot(t: Tree, slot: number): Tree | null {
  const cut = (t: Tree): Tree | null => {
    if (typeof t === 'number') return t === slot ? null : t
    const left = t.kids.map((k, i) => [cut(k), t.size[i]!] as const).filter((k): k is readonly [Tree, number] => k[0] !== null)
    return left.length ? split(t.dir, left.map((k) => k[0]), left.map((k) => k[1])) : null
  }
  const out = cut(t)
  return out === null ? null : tidy(out)
}
/** Splits the pane at `target` and puts `slot` on one side of it. */
export function insertSlot(t: Tree, target: number, side: Side, slot: number): Tree {
  const dir = side === 'left' || side === 'right' ? 'row' : 'col'
  const put = (t: Tree): Tree => {
    if (typeof t !== 'number') return { ...t, kids: t.kids.map(put) }
    return t === target ? split(dir, side === 'left' || side === 'top' ? [slot, t] : [t, slot]) : t
  }
  return tidy(put(t))
}
export function moveSlot(t: Tree, from: number, target: number, side: Side): Tree {
  const rest = from === target ? null : removeSlot(t, from)
  return rest === null ? t : insertSlot(rest, target, side, from)
}
/** Checks a saved layout before it is used. */
export function validTree(t: unknown): t is Tree {
  const ok = (t: any): boolean => (typeof t === 'number' ? Number.isInteger(t) && t >= 0 && t < SLOTS
    : !!t && (t.dir === 'row' || t.dir === 'col') && Array.isArray(t.kids) && t.kids.length > 1 && Array.isArray(t.size) && t.size.length === t.kids.length && t.size.every((s: unknown) => typeof s === 'number' && s > 0) && t.kids.every(ok))
  return ok(t) && new Set(slotsOf(t as Tree)).size === slotsOf(t as Tree).length
}
