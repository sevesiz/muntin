/** Motion used across the window. CSS handles hover and state changes; this handles things that come and go. */
import { cubicOut } from 'svelte/easing'
import { createSubscriber } from 'svelte/reactivity'
import { prefs } from './settings.svelte'

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const still = () => prefs.motion === 'off' || reduced.matches
export const EASE = 'cubic-bezier(.2,.8,.2,1)'
const ms = (n: number) => (still() ? 0 : n)

/** Dialogs, menus and cards: a short rise and fade. They leave faster than they come. */
export const pop = (_: Element, { y = 8, scale = 0.98, duration = 170 } = {}) => ({ duration: ms(duration), easing: cubicOut, css: (t: number, u: number) => `opacity:${t};transform:translateY(${u * y}px) scale(${scale + (1 - scale) * t})` })
export const fade = (_: Element, { duration = 140 } = {}) => ({ duration: ms(duration), css: (t: number) => `opacity:${t}` })
/** Notices come from the edge of the window and go back to it. */
export const side = (_: Element, { x = 24, duration = 200 } = {}) => ({ duration: ms(duration), easing: cubicOut, css: (t: number, u: number) => `opacity:${t};transform:translateX(${u * x}px)` })
/** Grows out of the pane or tile it belongs to, and shrinks back into it. */
export function lift(el: HTMLElement, { from, duration = 200 }: { from?: DOMRect; duration?: number }) {
  const r = el.getBoundingClientRect()
  const [x, y, w, h] = from ? [from.left - r.left, from.top - r.top, from.width / r.width, from.height / r.height] : [r.width * 0.01, 10, 0.98, 0.98]
  return { duration: ms(duration), easing: cubicOut, css: (t: number, u: number) => `transform:translate(${x * u}px,${y * u}px) scale(${1 - (1 - w) * u},${1 - (1 - h) * u});opacity:${Math.min(1, t * 1.8)}` }
}
let beats = 0
const beating = createSubscriber((update) => { const t = setInterval(() => { if (!document.hidden) { beats++; update() } }, 350); return () => clearInterval(t) })
/**
 * Counts up about three times a second, for signs that something is working. A CSS animation that never ends would
 * draw the window again for every frame of the screen, which used most of a processor core at 144 Hz.
 */
export const beat = () => { if (still()) return 0; beating(); return beats }
/** For lists that reorder. */
export const glide = () => ({ duration: ms(200), easing: cubicOut })

/** Changes colours everywhere at once with a cross-fade. */
export function crossfade(change: () => void) {
  if (still() || !document.startViewTransition) return change()
  document.startViewTransition(async () => { change(); await new Promise((r) => setTimeout(r, 30)) })
}
