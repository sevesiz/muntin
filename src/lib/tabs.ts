/** Moving sessions between tabs, without touching what else is in them. */
import { grid, removeSlot, SLOTS, slotsOf, type Tree } from './layout.ts'

type Item = { kind: string; id?: string }
export type Layout<C extends Item> = { tree: Tree; cells: (C | null)[]; at: number }
const holds = <C extends Item>(c: C | null | undefined, ids: string[]) => c?.kind === 'session' && ids.includes(c.id!)
const settle = <C extends Item>(l: Layout<C>): Layout<C> => (slotsOf(l.tree).includes(l.at) ? l : { ...l, at: slotsOf(l.tree)[0]! })

/** Takes sessions out. Their neighbours fill the space, and the last pane stays, empty. */
export function takeOut<C extends Item>(l: Layout<C>, ids: string[]): Layout<C> {
  let tree = l.tree
  for (const i of slotsOf(l.tree)) if (holds(l.cells[i], ids)) tree = removeSlot(tree, i) ?? tree
  return settle({ tree, cells: l.cells.map((c) => (holds(c, ids) ? null : c)), at: l.at })
}
/** Adds sessions: first in empty panes, otherwise in an even grid. Nothing when they don't fit. */
export function putIn<C extends Item>(l: Layout<C>, add: C[]): Layout<C> | null {
  const slots = slotsOf(l.tree), empty = slots.filter((i) => !l.cells[i])
  // A pane that was closed may still remember one of them.
  const cells = l.cells.map((c, i) => (!slots.includes(i) && holds(c, add.map((a) => a.id!)) ? null : c))
  if (add.length <= empty.length) {
    add.forEach((c, n) => (cells[empty[n]!] = c))
    return { ...l, cells }
  }
  const all = [...slots.flatMap((i) => l.cells[i] ?? []), ...add]
  if (all.length > SLOTS) return null
  return settle({ tree: grid(all.length), cells: Array.from({ length: SLOTS }, (_, i) => all[i] ?? null), at: Math.max(0, slots.filter((i) => l.cells[i]).indexOf(l.at)) })
}
export const isEmpty = <C extends Item>(l: Layout<C>) => slotsOf(l.tree).every((i) => !l.cells[i])
