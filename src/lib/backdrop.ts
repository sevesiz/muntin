import type { Attachment } from 'svelte/attachments'

/** Closes a dialog by a click beside it. Letting go there after selecting text inside doesn't count. */
export const backdrop = (close: (e: MouseEvent) => void): Attachment<HTMLElement> => (el) => {
  let began = false
  const down = (e: Event) => { began = e.target === el }
  const click = (e: MouseEvent) => { if (e.target === el && (began || !e.detail)) close(e); began = false }
  el.addEventListener('pointerdown', down)
  el.addEventListener('click', click)
  return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('click', click) }
}
