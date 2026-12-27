/**
 * The only place that knows what Claude Code's transcript lines mean.
 * The format is undocumented and changes, so: unknown content is shown as it is, never dropped,
 * and `unreadable` tells the window to fall back to the terminal.
 */
import { places } from './paths.ts'
import { REPORT, reportLine } from './manager.ts'
import { blocksOf, mark, saidIn } from './pastes.ts'
import type { Block, Turn } from './types'

type Json = Record<string, any>

/** A class instance, so Svelte leaves long conversations unproxied. Never changed after creation. */
export class LiveTurn implements Turn {
  id: string; role: Turn['role']; blocks: Block[]; images?: string[]; at?: number; end?: number; compact?: boolean
  constructor(t: Turn) { this.id = t.id; this.role = t.role; this.blocks = t.blocks; this.images = t.images; this.at = t.at; this.end = t.end; this.compact = t.compact }
}

const picture = (b: Json): string[] => (b?.type === 'image' && b.source?.type === 'base64' && /^image\/(png|jpeg|gif|webp)$/.test(b.source.media_type) ? [`data:${b.source.media_type};base64,${b.source.data}`] : [])
export const terminalTools = ['AskUserQuestion', 'ExitPlanMode']
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const time = (r: Json) => Date.parse(r.timestamp ?? '') || undefined
/** Only a session page on claude.ai is ever opened from a transcript. */
const address = (url: unknown) => (typeof url === 'string' && /^https:\/\/claude\.ai\/code\/session_\w+$/.test(url) ? url : '')
const firstLine = (s: string) => s.trim().split('\n')[0] ?? ''
const lines = (s: string) => (s ? s.replace(/\n$/, '').split('\n') : [])

export function shortPath(path: string, folder: string) {
  const p = path.replaceAll('\\', '/'), f = folder.replaceAll('\\', '/').replace(/\/$/, '')
  return p.toLowerCase().startsWith(f.toLowerCase() + '/') ? p.slice(f.length + 1) : p
}

/** Lines shared at both ends stay as context, and the middle is shown as replaced. */
export function diffLines(before: string, after: string): [' ' | '+' | '-', string][] {
  const a = lines(before), b = lines(after)
  let top = 0, end = 0
  while (top < a.length && top < b.length && a[top] === b[top]) top++
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const same = (l: string): [' ', string] => [' ', l]
  return [
    ...a.slice(Math.max(0, top - 3), top).map(same),
    ...a.slice(top, a.length - end).map((l): ['-', string] => ['-', l]),
    ...b.slice(top, b.length - end).map((l): ['+', string] => ['+', l]),
    ...a.slice(a.length - end, a.length - end + 3).map(same),
  ]
}

export function toolBlock(name: string, input: Json, folder: string): Block {
  const file = typeof input?.file_path === 'string' ? shortPath(input.file_path, folder) : ''
  if (name === 'Edit' && file && typeof input.old_string === 'string' && typeof input.new_string === 'string')
    return { t: 'diff', file, lines: diffLines(input.old_string, input.new_string) }
  if (name === 'Write' && file) return { t: 'tool', name, arg: file, result: `${lines(String(input.content ?? '')).length} lines`, output: clip(String(input.content ?? ''), 12_000) }
  if (name === 'AskUserQuestion' && Array.isArray(input?.questions)) return { t: 'tool', name: 'Question', arg: clip(input.questions.map((q: Json) => String(q?.question ?? '')).join(' '), 160), result: 'Waiting' }
  if (name === 'SendUserFile' && Array.isArray(input?.files)) return { t: 'sent', files: input.files.filter((f: unknown) => typeof f === 'string' && f), text: clip(String(input.caption ?? ''), 400) || undefined }
  if (name === 'ExitPlanMode') return { t: 'tool', name: 'Plan', arg: clip(firstLine(String(input?.plan ?? '')).replace(/^#+\s*/, ''), 160), result: 'Waiting' }
  const main = file || [input?.command, name.startsWith('mcp__') && input?.path, input?.pattern, input?.query, input?.url, input?.description, ...Object.values(input ?? {})].find((v) => typeof v === 'string' && v.trim()) || ''
  const label = name.startsWith('mcp__') ? name.split('__').slice(1).join(' ').replaceAll('_', ' ') : name
  return { t: 'tool', name: label, arg: clip(firstLine(main), 160), result: 'Running' }
}

/** What the user typed, or a short note for text that Claude Code added. */
export function readPrompt(raw: string): { text: string } | { note: string } | null {
  const text = raw.replace(/<system-reminder[^>]*>[\s\S]*?<\/system-reminder[^>]*>/g, '').replace(/<pasted_content[^>]*>\n?([\s\S]*?)\n?<\/pasted_content[^>]*>/g, (_, t) => mark(t)).replace(/<\/?pasted_content[^>]*>\n?/g, '').trim()
  if (!text) return null
  const tag = (n: string) => text.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1]?.trim()
  if (text.startsWith('<command-name>') || text.startsWith('<command-message>')) return { text: [tag('command-name'), tag('command-args')].filter(Boolean).join(' ') }
  if (text.startsWith('<bash-input>')) return { text: `! ${tag('bash-input') ?? ''}` }
  if (text.startsWith(REPORT)) return { note: `Report: ${reportLine(text)}` }
  if (text.startsWith('<task-notification>')) return { note: tag('summary') ?? 'A background task finished' }
  if (/^<(local-command|bash)-(stdout|stderr)>/.test(text)) {
    const out = text.replace(/<\/?[a-z-]+>/g, '').replace(/\x1b\[[\d;]*m/g, '').trim()
    return out ? { note: clip(out, 4000) } : null
  }
  if (text.startsWith('<local-command-caveat>')) return null
  if (text.startsWith('[Request interrupted by user')) return { note: 'You stopped this reply' }
  return { text }
}
const typed = (p: { text: string }) => blocksOf(p.text)

export class Transcript {
  turns: LiveTurn[] = []
  title = ''
  private named = false
  files = new Set<string>()
  /** Full paths that came up in the work: read, searched, in commands and their output, or in messages. The newest are last. */
  places = new Set<string>()
  /** Messages typed by the user, so a sent message can be matched to its line here. */
  said: { id: string; at?: number; text: string }[] = []
  get prompts() { return this.said.length }
  /** The tool that waits for a choice only the terminal shows, if any. */
  question = ''
  stopped = false
  /** Messages that Claude Code holds until it can pass them on, and all it has given back for editing. */
  queue: string[] = []
  back: string[] = []
  /** The session's address on claude.ai while Remote Control is on. */
  remote = ''
  private seen = 0
  private bad = 0
  private parent = new Map<string, string>()
  private home = new Map<string, string>() // line uuid -> turn id
  private tools = new Map<string, { turn: string; at: number; name: string }>()

  private at = ''
  private folder: string
  constructor(folder: string) { this.folder = folder }

  /** Many lines but nothing to show means the format has changed. */
  get unreadable() { return (this.seen >= 6 && !this.turns.length) || (this.bad >= 5 && this.bad > this.seen) }

  feed(rows: Json[], bad = 0) {
    this.bad += bad
    for (const r of rows) {
      try { this.row(r) } catch { this.bad++ }
    }
  }

  /** Takes back a prompt that was stopped before any reply. Claude Code returns it to its own input. */
  takeBack(): string | undefined {
    const last = this.turns.at(-1)
    if (last?.role !== 'user') return
    this.turns.pop()
    return saidIn(last)
  }

  /** Leaves out a message and what followed. In the file they stay, until the next message goes another way. */
  cut(id: string) { const i = this.turns.findIndex((t) => t.id === id); if (i >= 0) this.turns.length = i }
  /** How often the conversation was summarized. */
  get cuts() { return this.turns.filter((t) => t.compact).length }

  private went(...paths: string[]) {
    for (const p of paths) { this.places.delete(p); this.places.add(p) }
    if (this.places.size > 400) this.places = new Set([...this.places].slice(-300))
  }
  /** Long output is mostly a list or a log, so its start will do. */
  private look(text: string) { if (/[A-Za-z]:[\\/]|~[\\/]|\/[c-h]\//.test(text = text.slice(0, 20_000))) this.went(...places(text)) }

  private put(i: number, t: Turn) { this.turns[i] = new LiveTurn(t) }
  private push(role: Turn['role'], blocks: Block[], r: Json, images?: string[]) {
    const id = String(r.uuid ?? `${role}-${this.turns.length}-${this.seen}`)
    const at = time(r)
    this.turns.push(new LiveTurn({ id, role, blocks, images, at, end: at, compact: r.subtype === 'compact_boundary' }))
    if (r.uuid) this.home.set(r.uuid, id)
  }

  /** After a rewind, a prompt hangs off an earlier line. What came after that line was abandoned. */
  private rewind(r: Json) {
    let at: string | undefined = r.parentUuid, hops = 0
    while (at && !this.home.has(at) && hops++ < 5000) at = this.parent.get(at)
    const i = at ? this.turns.findIndex((t) => t.id === this.home.get(at!)) : -1
    if (i >= 0 && this.turns.slice(i + 1).some((t) => t.role !== 'note')) this.turns.length = i + 1
  }

  private row(r: Json) {
    if (r.uuid && r.parentUuid) this.parent.set(r.uuid, r.parentUuid)
    if (r.type === 'custom-title' || r.type === 'ai-title') {
      // A name that someone chose stays when Claude thinks of another.
      if (r.customTitle) this.named = true
      if (r.customTitle || !this.named) this.title = r.customTitle ?? r.aiTitle ?? this.title
      return
    }
    if (r.type === 'attachment') {
      const a = r.attachment
      if (a?.type !== 'queued_command' || a.isMeta) return
      this.user(a.prompt, r, a.origin?.kind ?? (a.commandMode === 'task-notification' ? a.commandMode : undefined))
      return
    }
    if (r.type === 'queue-operation') return this.hold(String(r.operation), typeof r.content === 'string' ? r.content : '')
    if (r.type === 'bridge-session') { this.remote = r.bridgeSessionId ? this.remote || address(`https://claude.ai/code/${String(r.bridgeSessionId).replace(/^cse_/, 'session_')}`) : ''; return }
    if (r.subtype === 'bridge_status') { this.remote = address(r.url); return }
    if (r.subtype === 'local_command') return this.local(String(r.content ?? ''), r)
    if (r.type === 'system') { if (r.subtype === 'compact_boundary') this.push('note', [{ t: 'p', text: 'Earlier messages were summarized to free up context' }], r); return }
    if (r.type !== 'user' && r.type !== 'assistant') return
    this.seen++
    // Claude Code notes where its shell is. Names in commands and answers can start there.
    if (typeof r.cwd === 'string' && r.cwd !== this.folder && r.cwd !== this.at) this.went((this.at = r.cwd))
    if (r.type === 'assistant') this.assistant(r)
    else if (r.isMeta && typeof r.message?.content === 'string' && r.message.content.startsWith('## Context Usage')) this.push('claude', [{ t: 'p', text: r.message.content }], r)
    else if (!r.isMeta && !r.isCompactSummary) this.user(r.message?.content, r, r.origin?.kind)
  }

  /** A command that Claude Code ran by itself, or what it printed. */
  private local(text: string, r: Json) {
    const p = readPrompt(text)
    if (!p) return
    if ('text' in p) return this.push('user', typed(p), r)
    // The grid of /context is drawn for a terminal. The same figures follow as a table.
    if (!/^Context usage\b/.test(p.note)) this.push('note', [{ t: 'p', text: p.note }], r)
  }

  private hold(what: string, text: string) {
    if (what === 'enqueue') this.queue.push(text)
    else { // One row for each message, also when all are given back at once.
      if (what === 'popAll') this.back.push(text)
      const i = what !== 'dequeue' ? this.queue.indexOf(text) : 0; if (i >= 0) this.queue.splice(i, 1)
    }
  }

  private user(content: unknown, r: Json, origin?: string) {
    const parts: Json[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
    const blocks: Block[] = [], images: string[] = []
    let note = ''
    for (const b of parts) {
      if (b.type === 'tool_result') { this.result(b, r); continue }
      if (b.type === 'image') { images.push(...picture(b)); continue }
      if (b.type !== 'text') { blocks.push(unknown(b)); continue }
      const p = readPrompt(String(b.text ?? ''))
      if (p && 'text' in p) { blocks.push(...typed(p)); this.look(p.text) }
      else if (p) note = p.note
    }
    if (note.startsWith('You stopped')) this.stopped = true
    if (origin && origin !== 'human' && blocks.length) { note ||= origin === 'auto-continuation' ? 'Claude Code continued by itself' : origin === 'task-notification' ? 'A background task finished' : 'Message from another session'; blocks.length = 0 }
    if (blocks.length || images.length) {
      this.rewind(r)
      this.stopped = false
      this.push('user', blocks, r, images)
      const t = this.turns.at(-1)!
      this.said.push({ id: t.id, at: t.at, text: saidIn(t) })
    } else if (note) this.push('note', [{ t: 'p', text: note }], r)
  }

  private result(b: Json, r: Json) {
    const tool = this.tools.get(b.tool_use_id)
    if (!tool) return
    if (r.uuid) this.home.set(r.uuid, tool.turn)
    if (terminalTools.includes(tool.name)) this.question = ''
    const i = this.turns.findIndex((t) => t.id === tool.turn)
    const turn = this.turns[i], was = turn?.blocks[tool.at]
    if (!turn || !was) return
    const parts: Json[] = Array.isArray(b.content) ? b.content : []
    const images = parts.flatMap(picture)
    const output = (parts.length ? parts.flatMap((p) => (p?.type === 'text' ? [String(p.text ?? '')] : [])).join('\n') : typeof b.content === 'string' ? b.content : '').replace(/\x1b\[[\d;]*m/g, '').trim()
    this.look(output)
    let now: Block = was
    if (was.t === 'tool') {
      const n = lines(output).length
      now = was.name === 'Write' && !b.is_error ? was : { ...was, result: b.is_error ? 'Failed' : n > 1 ? `${n} lines` : n || images.length ? 'Done' : 'No output', output: output || undefined, ...(images.length && { images }) }
    } else if (was.t === 'sent' && b.is_error) now = { ...was, failed: clip(output, 400) }
    else if (was.t === 'diff' && b.is_error) now = { ...was, failed: clip(output, 400) }
    this.put(i, { ...turn, blocks: turn.blocks.with(tool.at, now), end: time(r) ?? turn.end })
    if (images.length) this.shot(tool)
  }

  /** Only the newest pictures stay, because each can take a megabyte. */
  private shots: { turn: string; at: number }[] = []
  private shot(tool: { turn: string; at: number }) {
    this.shots.push(tool)
    const old = this.shots.length > 20 ? this.shots.shift()! : null, i = old ? this.turns.findIndex((t) => t.id === old.turn) : -1, was = this.turns[i]?.blocks[old?.at ?? 0]
    if (was?.t === 'tool') this.put(i, { ...this.turns[i]!, blocks: this.turns[i]!.blocks.with(old!.at, { ...was, images: undefined }) })
  }

  private assistant(r: Json) {
    const content: Json[] = Array.isArray(r.message?.content) ? r.message.content : typeof r.message?.content === 'string' ? [{ type: 'text', text: r.message.content }] : []
    if (content.length) this.stopped = false
    let last = this.turns.at(-1)
    for (const b of content) {
      if (b.type === 'thinking' || b.type === 'redacted_thinking' || (b.type === 'text' && !b.text?.trim())) continue
      if (last?.role !== 'claude') { this.push('claude', [], r); last = this.turns.at(-1)! }
      let block: Block
      if (b.type === 'text') { block = { t: 'p', text: b.text }; this.look(String(b.text)) }
      else if (b.type === 'tool_use') {
        block = toolBlock(String(b.name), b.input ?? {}, this.folder)
        this.tools.set(b.id, { turn: last.id, at: last.blocks.length, name: b.name })
        if (terminalTools.includes(b.name)) this.question = b.name
        for (const [k, v] of Object.entries(b.input ?? {})) if (typeof v === 'string') /^(file_path|notebook_path|path|cwd|folder)$/.test(k) ? /^([A-Za-z]:|~)[\\/]/.test(v) && this.went(v) : /^(command|pattern|prompt)$/.test(k) && this.look(v)
        if (['Edit', 'Write', 'NotebookEdit'].includes(b.name)) this.files.add(shortPath(String(b.input?.file_path ?? b.input?.notebook_path ?? ''), this.folder))
      } else block = unknown(b)
      this.put(this.turns.length - 1, { ...last, blocks: [...last.blocks, block], end: time(r) ?? last.end })
      last = this.turns.at(-1)!
    }
    if (last && r.uuid) this.home.set(r.uuid, last.id)
  }
}

const unknown = (b: Json): Block => ({ t: 'unknown', kind: String(b.type ?? 'content'), text: clip(JSON.stringify(b, null, 2), 4000) })
