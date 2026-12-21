/** Reads every transcript on this computer and prints counts only, never their text. Run after a Claude Code update. */
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Transcript } from '../src/lib/transcript.ts'

const root = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects')
const total = { files: 0, unreadable: 0, turns: 0, prompts: 0, notes: 0, empty: 0 }, unknown: Record<string, number> = {}, pending: Record<string, number> = {}
for (const d of readdirSync(root)) for (const f of statSync(join(root, d)).isDirectory() ? readdirSync(join(root, d)) : []) {
  if (!f.endsWith('.jsonl')) continue
  const path = join(root, d, f), size = statSync(path).size, len = Math.min(size, 8_000_000), buf = Buffer.alloc(len)
  const fd = openSync(path); readSync(fd, buf, 0, len, size - len); closeSync(fd)
  const rows: any[] = []; let bad = 0
  const text = buf.toString('utf8').split('\n')
  for (const l of len < size ? text.slice(1) : text) if (l) try { rows.push(JSON.parse(l)) } catch { bad++ }
  const t = new Transcript(rows.find((r) => r.cwd)?.cwd ?? '')
  t.feed(rows.filter((r) => !r.isSidechain), bad)
  total.files++; total.turns += t.turns.length; total.prompts += t.prompts
  if (t.unreadable) total.unreadable++
  if (!t.turns.length) total.empty++
  for (const x of t.turns) { if (x.role === 'note') total.notes++; for (const b of x.blocks) { if (b.t === 'unknown') unknown[b.kind] = (unknown[b.kind] ?? 0) + 1; if (b.t === 'tool' && b.result === 'Running') pending[b.name] = (pending[b.name] ?? 0) + 1 } }
}
console.log(total, { unknown, pending })
