import type { Block, Session } from './types'

export type LogLine = { name: string; arg: string; state: string; key: number }
const line = (b: Block): Omit<LogLine, 'key'> | null =>
  b.t === 'tool' ? { name: b.name, arg: b.arg, state: b.result }
  : b.t === 'diff' ? { name: 'Edit', arg: b.file, state: b.failed ? 'Failed' : `+${b.lines.filter((l) => l[0] === '+').length} −${b.lines.filter((l) => l[0] === '-').length}` }
  : null

/** What a session is doing: the last thing Claude said about it, and the work since then. */
export function activity(s: Session, max = 4): { said: string; log: LogLine[] } {
  const turn = s.turns.findLast((t) => t.role !== 'note')
  if (turn?.role !== 'claude') return { said: '', log: [] }
  const at = turn.blocks.findLastIndex((b) => b.t === 'p')
  const p = turn.blocks[at]
  return {
    said: p?.t === 'p' ? p.text.replaceAll(/[*`#]/g, '').trim() : '',
    log: turn.blocks.slice(at + 1).flatMap((b, key) => { const l = line(b); return l ? [{ ...l, key: at + key }] : [] }).slice(-max),
  }
}
