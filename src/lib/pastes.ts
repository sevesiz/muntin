/** Long pasted text stands as one line in the message box, as in Claude Code. On its way through Muntin it is held between two marks. */
import type { Block, Turn } from './types'

const OPEN = '\uE000', CLOSE = '\uE001'
/** Claude Code's own rule: four lines, or a very long one. */
export const folds = (t: string) => t.length > 800 || t.split('\n', 4).length > 3
export const mark = (t: string) => OPEN + t + CLOSE
export const plain = (t: string) => t.replace(/[\uE000\uE001]/g, '')
export const marked = (t: string) => t.includes(OPEN)
export const lineCount = (t: string) => t.replace(/\n$/, '').split('\n').length

/** The parts of a message in order: typed and pasted. */
export function pieces(t: string): { text: string; pasted: boolean }[] {
  return t.split(/(\uE000[^\uE001]*\uE001)/).filter(Boolean).map((x) => ({ text: plain(x), pasted: x[0] === OPEN }))
}

const token = /\[Pasted text #(\d+), \d+ lines?\]/g
/** Holds a pasted text and returns what stands for it in the box. */
export function hold(texts: string[], t: string): string {
  let i = texts.indexOf(t)
  if (i < 0) i = texts.push(t) - 1
  const n = lineCount(t)
  return `[Pasted text #${i + 1}, ${n} ${n === 1 ? 'line' : 'lines'}]`
}
/** Puts the pasted texts back where they belong. */
export const fill = (draft: string, texts: string[] = []): string => draft.replace(token, (all, n) => (texts[n - 1] === undefined ? all : mark(texts[n - 1]!)))
/** The other way round, for a message that returns to the box. */
export const fold = (t: string, texts: string[]): string => pieces(t).map((p) => (p.pasted ? hold(texts, p.text) : p.text)).join('')
export const tokens = (draft: string, texts: string[] = []): { token: string; text: string; from: number }[] =>
  [...draft.matchAll(token)].flatMap((m) => (texts[+m[1]! - 1] === undefined ? [] : [{ token: m[0], text: texts[+m[1]! - 1]!, from: m.index }]))

/** A message as blocks. Versions before 0.1.5 sent everything as a paste, so a short message that is nothing else counts as typed. */
export function blocksOf(t: string): Block[] {
  const all = pieces(t).map((p) => ({ ...p, text: p.pasted ? p.text : p.text.trim() })).filter((p) => p.text.trim())
  const alone = all.length === 1 && lineCount(all[0]!.text) <= 20 && all[0]!.text.length <= 2000
  return all.map((p) => ({ t: 'p', text: p.text, ...(p.pasted && !alone && { pasted: true }) }))
}
/** What was said, with its marks, for the message box. */
export const saidIn = (t?: Turn): string => t?.blocks.flatMap((b) => (b.t === 'p' ? [b.pasted ? mark(b.text) : b.text] : [])).join('\n') ?? ''

/** Claude Code takes four lines at once for a paste. Typed text goes in smaller pieces, so that only what was pasted counts as that. */
export function keystrokes(t: string): string[] {
  return pieces(t).flatMap((p) => (p.pasted ? [p.text] : (p.text.match(/(?:[^\n]*\n){2}|[^]+$/g) ?? []).flatMap((x) => x.match(/[^]{1,600}/gu) ?? [])))
}
