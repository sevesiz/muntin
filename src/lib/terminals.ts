/** Real terminals. Each lives as long as its process, whether or not it is on screen. */
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'

type Entry = { term: Terminal; fit: FitAddon; host: HTMLElement; resize: (cols: number, rows: number) => void }
const all = new Map<string, Entry>()

export function createTerminal(tab: string, build: number, input: (data: string) => void, resize: Entry['resize']) {
  const term = new Terminal({
    cols: 120, rows: 36, scrollback: 5000, fontSize: 13.5, lineHeight: 1.25, cursorBlink: true,
    fontFamily: "'JetBrains Mono Variable', 'Cascadia Mono', Consolas, 'Malgun Gothic', monospace",
    theme: { background: '#101112', foreground: '#dcdcda', cursor: '#dcdcda', selectionBackground: '#3a4a7a' },
    windowsPty: { backend: 'conpty', buildNumber: build || 22621 },
  })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.onData(input)
  // Copy when text is selected; otherwise Ctrl+C reaches Claude Code. Muntin's own shortcuts pass through.
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown' || !e.ctrlKey || e.altKey) return true
    if (e.key === 'c' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false }
    return !['`', '\\', ',', 'k', 'v', 'e', 'D'].includes(e.key)
  })
  const host = document.createElement('div')
  host.style.cssText = 'width:100%;height:100%'
  all.set(tab, { term, fit, host, resize })
  return term
}
export function showTerminal(tab: string, into: HTMLElement) {
  const t = all.get(tab)
  if (!t) return () => {}
  into.append(t.host)
  if (!t.term.element) t.term.open(t.host)
  const size = () => { if (into.clientWidth > 40 && into.clientHeight > 40) { t.fit.fit(); t.resize(t.term.cols, t.term.rows) } }
  const watch = new ResizeObserver(size)
  watch.observe(into)
  t.term.focus()
  return () => { watch.disconnect(); if (t.host.parentElement === into) t.host.remove() }
}
/** Claude Code draws for a dark terminal by default, so terminals use a theme's dark colours in light mode too. */
export function paintTerminal(tab: string, background: string, foreground: string) {
  const t = all.get(tab)
  if (t) t.term.options.theme = { ...t.term.options.theme, background, foreground, cursor: foreground }
}
export function dropTerminal(tab: string) { all.get(tab)?.term.dispose(); all.delete(tab) }
