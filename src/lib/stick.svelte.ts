import type { Attachment } from 'svelte/attachments'

const places = new Map<string, { at: string; by: number }>()

/**
 * Keeps a conversation at its end while it grows, until the reader scrolls up.
 * `sent` changes when the reader sends something, which always goes back to the end.
 */
export const stick = (sent: () => unknown, id: string): Attachment<HTMLElement> => (el) => {
  let follow = true, top = 0, was: unknown, noting: ReturnType<typeof setTimeout> | undefined
  /** Where the reader was in this conversation, by the question at the top. */
  const place = places.get(id)
  function back() {
    const at = place && el.querySelector<HTMLElement>(`[data-exchange="${CSS.escape(place.at)}"]`)
    if (!at) return
    follow = false
    el.scrollTop += at.getBoundingClientRect().top - el.getBoundingClientRect().top + place.by
    top = el.scrollTop
  }
  function note() {
    if (!el.isConnected || !el.clientHeight) return
    if (follow) { places.delete(id); return }
    const y = el.getBoundingClientRect().top
    const at = [...el.querySelectorAll<HTMLElement>('[data-exchange]')].find((x) => x.getBoundingClientRect().bottom > y)
    if (at) places.set(id, { at: at.dataset.exchange!, by: y - at.getBoundingClientRect().top })
  }
  const near = () => el.scrollHeight - el.scrollTop - el.clientHeight < 80
  const down = () => { if (follow) el.scrollTop = el.scrollHeight; else if (near()) follow = true }
  const scrolled = () => {
    if (near()) follow = true
    else if (el.scrollTop < top - 2) follow = false
    top = el.scrollTop
    clearTimeout(noting)
    noting = setTimeout(note, 150)
  }
  // Opening something keeps it in view, instead of jumping past it to the end.
  const clicked = (e: Event) => { if ((e.target as Element).closest('summary, [aria-expanded]')) follow = false }
  const size = new ResizeObserver(down)
  size.observe(el)
  for (const c of el.children) size.observe(c)
  back()
  el.addEventListener('scroll', scrolled, { passive: true })
  el.addEventListener('click', clicked, true)
  $effect(() => {
    const now = sent()
    if (was !== undefined && now !== was) { follow = true; requestAnimationFrame(down) }
    was = now
  })
  return () => { clearTimeout(noting); size.disconnect(); el.removeEventListener('scroll', scrolled); el.removeEventListener('click', clicked, true) }
}
