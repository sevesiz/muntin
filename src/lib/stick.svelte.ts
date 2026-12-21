import type { Attachment } from 'svelte/attachments'

/** Keeps a conversation scrolled to its end unless the reader has scrolled up. */
export const stick = (watch: () => unknown): Attachment<HTMLElement> => (el) => {
  let first = true
  $effect(() => {
    watch()
    if (first || el.scrollHeight - el.scrollTop - el.clientHeight < 400) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight))
    first = false
  })
}
