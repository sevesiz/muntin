/** A conversation as questions, each with the work and the answer that followed it. */
import type { Block, Turn } from './types'

export type Exchange = { id: string; ask?: Turn; rest: Turn[] }
/** Something that happened on the way to an answer: a block, or a line from Claude Code itself. */
export type Step = Block | { t: 'note'; text: string }

const textOf = (t: Turn) => t.blocks.map((b) => (b.t === 'p' ? b.text : '')).join('\n').trim()
const same = (a: Turn[], b: Turn[]) => a.length === b.length && a.every((t, i) => t === b[i])
/** What the manager was told about the others, and not by the user. */
export const isReport = (t?: Turn) => t?.role === 'note' && textOf(t).startsWith('Report: ')
/** `apart`: a report begins an exchange of its own. Keeps the objects from last time where nothing changed, so only the exchange that grew is drawn again. */
export function exchanges(turns: Turn[], before: Exchange[] = [], apart = false): Exchange[] {
  const out: Exchange[] = []
  for (const t of turns) {
    if (t.role === 'user') out.push({ id: t.id, ask: t, rest: [] })
    else if (apart && isReport(t)) out.push({ id: t.id, rest: [t] })
    else if (out.length) out.at(-1)!.rest.push(t)
    else out.push({ id: `before ${t.id}`, rest: [t] })
  }
  const old = new Map(before.map((e) => [e.id, e]))
  return out.map((e) => { const o = old.get(e.id); return o && o.ask === e.ask && same(o.rest, e.rest) ? o : e })
}

const isStep = (b: Step) => b.t === 'diff' || b.t === 'tool' || b.t === 'unknown' || (b.t === 'ask' && !!b.answer)
/** The answer is what Claude wrote after its last piece of work. The rest is how it got there. */
export function parts(rest: Turn[]) {
  const all: Step[] = [], compacted = rest.some((t) => t.compact)
  for (const t of rest) {
    if (t.compact) continue
    if (t.role === 'note') all.push({ t: 'note', text: textOf(t) })
    else all.push(...t.blocks)
  }
  const at = all.findLastIndex(isStep) + 1, end = all.slice(at)
  return {
    steps: all.slice(0, at), compacted,
    answer: end.filter((s): s is Block => s.t !== 'note'),
    notes: end.flatMap((s) => (s.t === 'note' ? [s.text] : [])),
  }
}

/** What Claude said on the way, and the work in between. Lines from Claude Code itself go with the work. */
export function stages(steps: Step[]): ({ said: Block[] } | { work: Step[] })[] {
  const out: ({ said: Block[] } | { work: Step[] })[] = []
  for (const s of steps) {
    const was = out.at(-1)
    if (isStep(s) || s.t === 'note') { if (was && 'work' in was) was.work.push(s); else out.push({ work: [s] }) }
    else if (was && 'said' in was) was.said.push(s as Block)
    else out.push({ said: [s as Block] })
  }
  return out
}

const kinds: [string, string, RegExp][] = [
  ['command', 'commands', /^(Bash|PowerShell|Shell|Command)$/], ['read', 'reads', /^(Read|Grep|Glob|LS|Search|WebSearch|WebFetch|ToolSearch)$/],
  ['edit', 'edits', /^(Edit|Write|NotebookEdit)$/], ['agent', 'agents', /^(Agent|Task)$/], ['question', 'questions', /^Question$/], ['plan', 'plans', /^Plan$/],
]
/** Such as "3 commands, 1 edit". */
export function tally(steps: Step[]): string {
  const n = new Map<string, number>()
  let failed = 0
  for (const s of steps) {
    if (s.t !== 'diff' && s.t !== 'tool') continue
    const name = s.t === 'diff' ? 'Edit' : s.name, k = kinds.find(([, , r]) => r.test(name))?.[0] ?? 'other tool'
    n.set(k, (n.get(k) ?? 0) + 1)
    if (s.t === 'diff' ? s.failed : s.result === 'Failed') failed++
  }
  const said = [...n].map(([k, c]) => `${c} ${c === 1 ? k : kinds.find((x) => x[0] === k)?.[1] ?? `${k}s`}`)
  return (said.join(', ') || (steps.length === 1 ? '1 step' : `${steps.length} steps`)) + (failed ? `, ${failed} failed` : '')
}
/** Files that were changed, with the lines added and removed where they are known. */
export function changed(steps: Step[]): { file: string; add: number; del: number }[] {
  const files = new Map<string, { file: string; add: number; del: number }>()
  for (const s of steps) {
    const file = s.t === 'diff' && !s.failed ? s.file : s.t === 'tool' && /^(Edit|Write|NotebookEdit)$/.test(s.name) && s.result !== 'Failed' ? s.arg : ''
    if (!file) continue
    const f = files.get(file) ?? { file, add: 0, del: 0 }
    if (s.t === 'diff') for (const [k] of s.lines) { if (k === '+') f.add++; else if (k === '-') f.del++ }
    files.set(file, f)
  }
  return [...files.values()]
}
/** One line that stands for a longer text. */
export function gist(blocks: Block[]): string {
  const ps = blocks.flatMap((b) => (b.t === 'p' ? [b.text] : []))
  const line = (ps.find((p) => p.startsWith('**')) ?? ps[0] ?? '').split('\n').find((l) => /[\p{L}\p{N}]/u.test(l)) ?? ''
  return line.replace(/^[#>\s-]+/, '').replaceAll(/\*\*|`/g, '').trim().slice(0, 240)
}
export function span(ms: number): string {
  const s = Math.round(ms / 1000), m = Math.round(s / 60)
  if (s < 1) return ''
  return s < 60 ? `${s} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
/** Pictures reach Claude as the names of files, each on a line of its own. */
export function apart(text: string): { text: string; pictures: string[] } {
  const names = /^.*[\\/]muntin-images[\\/]([\w-]+\.\w+)$/gm
  return { text: text.replace(names, '').replace(/\n{3,}/g, '\n\n').trim(), pictures: [...text.matchAll(names)].map((m) => m[1]!) }
}
export const attached = (n: number) => (n > 1 ? `${n} images attached` : n ? 'Image attached' : '')
/** The question in one line, without its pictures. */
export function asked(e: Exchange): string {
  const text = e.ask?.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n') ?? ''
  return apart(text).text.replace(/\s+/g, ' ').trim().slice(0, 240) || 'Image'
}
export function clock(at?: number): string {
  if (!at) return ''
  const d = new Date(at), time = d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`
}
