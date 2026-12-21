import type { Block } from './types'
type Diff = Extract<Block, { t: 'diff' }>

/** Splits the output of `git diff` into files. */
export function readDiff(text: string): (Diff & { note?: string })[] {
  const out: (Diff & { note?: string })[] = []
  let now: (Diff & { note?: string }) | undefined, body = false
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      now = { t: 'diff', file: line.slice(line.lastIndexOf(' b/') + 3), lines: [] }
      out.push(now)
      body = false
    } else if (!now) continue
    else if (line.startsWith('@@')) { if (body) now.lines.push([' ', '⋯']); body = true }
    else if (!body) {
      if (line.startsWith('+++ b/')) now.file = line.slice(6).replace(/\t$/, '')
      else if (line.startsWith('new file')) now.note = 'New'
      else if (line.startsWith('deleted file')) now.note = 'Deleted'
      else if (line.startsWith('rename from ')) now.note = `Renamed from ${line.slice(12)}`
      else if (line.startsWith('Binary files')) now.note = 'Binary file'
    } else if (line[0] === '+' || line[0] === '-' || line[0] === ' ') now.lines.push([line[0], line.slice(1)])
  }
  return out
}
