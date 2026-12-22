/** Where the pointer has to rest for a pane to be enlarged, and how far it may leave before the pane goes back. */
export type Box = { left: number; top: number; right: number; bottom: number }
export type Zone = 'pane' | 'middle' | 'bar'
export const BAR = 38

/** `size` is a percentage of the pane's width and height, for the middle. */
export function zoneOf(b: Box, zone: Zone, size: number, bar = BAR): Box {
  if (zone === 'pane') return b
  if (zone === 'bar') return { ...b, bottom: Math.min(b.bottom, b.top + bar) }
  const x = ((b.right - b.left) * (1 - size / 100)) / 2, y = ((b.bottom - b.top) * (1 - size / 100)) / 2
  return { left: b.left + x, top: b.top + y, right: b.right - x, bottom: b.bottom - y }
}
export const within = (b: Box, x: number, y: number, by = 0) => x >= b.left - by && x <= b.right + by && y >= b.top - by && y <= b.bottom + by
