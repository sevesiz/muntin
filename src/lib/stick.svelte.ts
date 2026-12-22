import type { Attachment } from 'svelte/attachments'

/**
 * Keeps a conversation at its end while it grows, until the reader scrolls up.
 * `sent` changes when the reader sends something, which always goes back to the end.
 */
export const stick = (sent: () => unknown): Attachment<HTMLElement> => (el) => {
  let follow = true, top = 0, was: unknown
  const near = () => el.scrollHeight - el.scrollTop - el.clientHeight < 80
  const down = () => { if (follow) el.scrollTop = el.scrollHeight; else if (near()) follow = true }
  const scrolled = () => {
    if (near()) follow = true
    else if (el.scrollTop < top - 2) follow = false
    top = el.scrollTop
  }
  // Opening something keeps it in view, instead of jumping past it to the end.
  const clicked = (e: Event) => { if ((e.target as Element).closest('summary, [aria-expanded]')) follow = false }
  const size = new ResizeObserver(down)
  size.observe(el)
  for (const c of el.children) size.observe(c)
  el.addEventListener('scroll', scrolled, { passive: true })
  el.addEventListener('click', clicked, true)
  $effect(() => {
    const now = sent()
    if (was !== undefined && now !== was) { follow = true; requestAnimationFrame(down) }
    was = now
  })
  return () => { size.disconnect(); el.removeEventListener('scroll', scrolled); el.removeEventListener('click', clicked, true) }
}
