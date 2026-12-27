/** Real terminals. Each lives as long as its process, whether or not it is on screen. */
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'

type Entry = { term: Terminal; fit: FitAddon; host: HTMLElement; resize: (cols: number, rows: number) => void; quiet: number }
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
    // A key meant for what was here a moment ago must not answer a question that has just appeared.
    if (Date.now() < entry.quiet || (e.key === 'Enter' && e.repeat)) { e.preventDefault(); return false }
    if (e.type !== 'keydown' || !e.ctrlKey || e.altKey) return true
    if (e.key.toLowerCase() === 'c' && !e.shiftKey && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false }
    if (e.shiftKey && e.key.toLowerCase() === 't') return false
    return !['`', '\\', ',', 'k', 'v', 'e', 'd', 'tab'].includes(e.key.toLowerCase())
  })
  const host = document.createElement('div')
  host.style.cssText = 'width:100%;height:100%'
  const entry: Entry = { term, fit, host, resize, quiet: 0 }
  all.set(tab, entry)
  return term
}
/** `take`: whether it may have the keyboard. Several can appear at once, and only the one in use should get what is typed. */
export function showTerminal(tab: string, into: HTMLElement, take: boolean) {
  const t = all.get(tab)
  if (!t) return () => {}
  into.append(t.host)
  if (!t.term.element) t.term.open(t.host)
  const size = () => { sizes.delete(tab); if (into.clientWidth > 40 && into.clientHeight > 40) { t.fit.fit(); t.resize(t.term.cols, t.term.rows) } }
  const watch = new ResizeObserver(size)
  watch.observe(into)
  t.quiet = Date.now() + 500
  if (take) t.term.focus()
  return () => { watch.disconnect(); if (t.host.parentElement === into) t.host.remove() }
}
/** The last lines that aren't empty, the lowest first. */
function foot(tab: string, n: number, trim = true): string[] {
  const b = all.get(tab)?.term.buffer.active, last: string[] = []
  if (b) for (let i = b.length - 1; i >= 0 && last.length < n; i--) { const l = b.getLine(i)?.translateToString(true) ?? ''; if (l.trim()) last.push(trim ? l.trim() : l) }
  return last
}
/** What the terminal's lowest lines say about the session. `ready`: the message box is there, so no menu covers it. */
export function glance(tab: string): { mode?: string; canBack: boolean; ready: boolean } {
  const l = foot(tab, 14), at = l.findIndex((x) => /^─{10}/.test(x)), rows = l.slice(0, at < 0 ? 6 : at + 1).join('\n')
  const mode = /\b(manual|plan|auto|bypass permissions) mode on\b|\b(accept edits|don.t ask|bypass permissions) on\b/i.exec(rows)
  const name = (mode?.[1] ?? mode?.[2] ?? '').toLowerCase()
  return { mode: name === 'accept edits' ? 'acceptEdits' : name || undefined, canBack: l.some((x) => /ctrl\+b to run in background/i.test(x)), ready: at >= 0 && l.slice(at + 1).some((x) => x.startsWith('❯')) && !asking(tab) }
}
/** A menu covers the message box, also when it is cut off below. */
export const covered = (tab: string) => asking(tab) || /^▔{10}/.test(foot(tab, 60, false).find((l) => /^[▔─]{10}/.test(l)) ?? '')
/** The menu on show, from its top border down. Empty when there is none. */
export function menuLines(tab: string): string[] {
  const b = all.get(tab)?.term.buffer.active, out: string[] = []
  if (!b || !covered(tab)) return out
  for (let i = b.length - 1; i >= Math.max(0, b.length - 400); i--) {
    const l = b.getLine(i)?.translateToString(true) ?? ''
    out.unshift(l)
    // A resumed session draws the border with another character.
    if (/^[▔─]{10}/.test(l)) return out
  }
  return []
}
/** The tab that a menu highlights in its first line. */
export function markedTab(tab: string): string {
  const b = all.get(tab)?.term.buffer.active, n = menuLines(tab).slice(1).findIndex((l) => l.trim()) + 1
  if (!b || !n) return ''
  const line = b.getLine(Array.from({ length: b.length }, (_, i) => b.length - 1 - i).find((i) => /^[▔─]{10}/.test(b.getLine(i)?.translateToString(true) ?? ''))! + n)
  let out = ''
  for (let x = 0; line && x < line.length; x++) { const c = line.getCell(x); if (c && (c.isInverse() || !c.isBgDefault())) out += c.getChars() || ' ' }
  return out.trim()
}
/** Makes the terminal long, so that a list is drawn whole. Its own size comes back once it is on screen, or with `null`. */
const sizes = new Map<string, [number, number]>()
export function stretch(tab: string, size: [number, number] | null) {
  const t = all.get(tab), was = sizes.get(tab)
  if (!t || (size ? was : !was)) return
  if (size) sizes.set(tab, [t.term.cols, t.term.rows]); else sizes.delete(tab)
  const [cols, rows] = size ?? was!
  t.term.resize(cols, rows)
  t.resize(cols, rows)
}
/** What the last command printed above the message box, where the conversation doesn't tell it. `note`: a line of its own, without the command. */
export function printed(tab: string): { text: string; note: boolean } {
  const l = foot(tab, 60, false), at = l.findIndex((x) => /^─{10}/.test(x)), top = l.findIndex((x, i) => i > at && /^─{10}/.test(x)), out: string[] = []
  if (at < 0 || top < 0) return { text: '', note: false }
  for (const x of l.slice(top + 1)) {
    if (/^\s{24}/.test(x)) continue // The effort, on the right.
    if (/^\s*[❯●✻▎]/.test(x)) break
    out.unshift(x.replace(/^\s*[⎿∷]?\s*/, ''))
    if (/^\s*∷/.test(x)) return { text: out.join(' '), note: true }
  }
  return { text: out.join(' '), note: false }
}
/** All that the last command printed, line by line. */
export function output(tab: string): string {
  const l = foot(tab, 400, false), at = l.findIndex((x) => /^─{10}/.test(x)), top = l.findIndex((x, i) => i > at && /^─{10}/.test(x)), out: string[] = []
  if (at < 0 || top < 0) return ''
  for (const x of l.slice(top + 1)) {
    if (/^\s*[❯●✻▎]/.test(x)) break
    out.unshift(x.replace(/^\s*⎿\s?/, '').replace(/^ {5}/, ''))
    if (/^\s*⎿/.test(x)) return out.map((t) => t.trimEnd()).join('\n')
  }
  return ''
}
/** Claude Code says that it is at work. */
export const busyNow = (tab: string) => foot(tab, 14).some((l) => /esc to (interrupt|cancel)/i.test(l))
/** What stands in Claude Code's own message box. */
export function typed(tab: string): string {
  const l = foot(tab, 40), at = l.findIndex((x) => /^─{10}/.test(x)), top = l.findIndex((x, i) => i > at && /^─{10}/.test(x))
  return at < 0 || top < 0 ? '' : l.slice(at + 1, top).reverse().join('\n').replace(/^[❯!]\s*/, '').trim()
}
/** Claude Code shows a menu or a question, so anything typed now would answer it. Its last lines say which keys do that. */
export function asking(tab: string): boolean {
  return foot(tab, 2).some((l) => /\b(enter to (confirm|select)|esc to (cancel|exit|close|go back|reject|skip|dismiss))\b/i.test(l))
}
/** Claude Code draws for a dark terminal by default, so terminals use a theme's dark colours in light mode too. */
export function paintTerminal(tab: string, background: string, foreground: string) {
  const t = all.get(tab)
  if (t) t.term.options.theme = { ...t.term.options.theme, background, foreground, cursor: foreground }
}
export function dropTerminal(tab: string) { all.get(tab)?.term.dispose(); all.delete(tab); sizes.delete(tab) }
