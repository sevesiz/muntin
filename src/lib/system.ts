/** What differs between Windows and macOS. The preview can show either with ?os=mac. */
const asked = 'location' in globalThis && !('__TAURI_INTERNALS__' in globalThis) ? new URLSearchParams(location.search).get('os') : null
export const mac = asked ? asked === 'mac' : /^Mac/.test(globalThis.navigator?.platform ?? '')
export const systemName = mac ? 'macOS' : 'Windows'

type Keys = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>
/** The key that shortcuts use: Command on a Mac, where Ctrl belongs to the terminal and to moving in text. */
export const mod = (e: Keys, onMac = mac) => (onMac ? e.metaKey : e.ctrlKey)
/** Shortcuts keep Ctrl on a Mac where macOS uses Command itself: the next tab or window, and minimizing. */
export const control = (e: Keys & Pick<KeyboardEvent, 'key' | 'code'>, onMac = mac) => mod(e, onMac) || (onMac && e.ctrlKey && (e.key === 'Tab' || e.code === 'Backquote' || e.code === 'KeyM'))

/** Names a shortcut the way this system does: "Ctrl Shift D" is "⇧⌘D" on a Mac. */
export function keys(text: string, onMac = mac): string {
  if (!onMac) return text
  const parts = text.split(' '), last = parts.at(-1)!
  const own = last === '`' || last === 'M' || last === 'Tab'
  return `${own ? '⌃' : ''}${parts.includes('Shift') ? '⇧' : ''}${own ? '' : '⌘'}${last === 'Enter' ? '↩' : last}`
}

/** How long ago something was, or its time or day. */
export function when(ms: number) {
  const min = Math.floor((Date.now() - ms) / 60_000), d = new Date(ms)
  if (min < 1) return 'now'
  if (min < 60) return `${min} min`
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}
