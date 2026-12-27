/** The only place that knows what the parts of a Codex conversation mean. Checked with Codex 0.179.0. */
import { blocksOf, lineCount, mark, pieces, plain } from './pastes.ts'
import { LiveTurn, shortPath } from './transcript.ts'
import type { Block, Question, Turn } from './types'

type Json = Record<string, any>
export type CodexTurn = { id: string; status: string; items: Json[]; error?: Json | null; startedAt?: number | null; completedAt?: number | null }

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const first = (s: string) => s.trim().split('\n')[0] ?? ''
const lines = (s: string) => (s ? s.replace(/\r?\n$/, '').split(/\r?\n/) : [])

/** Codex gives new files as their text, and changes as a patch. */
export function patchLines(kind: string, diff: string): [' ' | '+' | '-', string][] {
  if (kind !== 'update') return lines(diff).map((l) => [kind === 'delete' ? '-' : '+', l])
  return lines(diff).flatMap((l): [' ' | '+' | '-', string][] => (/^(@@|\\ No newline|diff --git |index [\da-f]|--- |\+\+\+ )/.test(l) ? [] : l[0] === '+' || l[0] === '-' ? [[l[0], l.slice(1)]] : [[' ', l.slice(1)]]))
}
export function changeBlocks(item: Json, folder: string): Block[] {
  const failed = item.status === 'declined' ? 'Not allowed' : item.status === 'failed' ? 'The change couldn’t be made' : undefined
  return (item.changes ?? []).map((c: Json): Block => ({ t: 'diff', file: shortPath(String(c.path), folder), lines: patchLines(String(c.kind?.type), String(c.diff ?? '')), ...(failed && { failed }) }))
}

/** What a command does, without the shell that Codex wraps around it. */
export const commandOf = (item: Json): string => {
  const said = (item.commandActions ?? []).map((a: Json) => a.command).filter(Boolean)
  return said.length ? said.join(' && ') : String(item.command ?? '')
}
function outcome(item: Json, output: string): string {
  if (item.status === 'inProgress') return 'Running'
  if (item.status === 'declined') return 'Not allowed'
  if (item.status === 'failed' || item.exitCode || item.success === false) return 'Failed'
  const n = lines(output).length
  return n > 1 ? `${n} lines` : n ? 'Done' : 'No output'
}

function blocks(item: Json, folder: string): Block[] {
  switch (item.type) {
    case 'agentMessage': case 'plan': return item.text?.trim() ? [{ t: 'p', text: item.text }] : []
    case 'commandExecution': {
      const acts: Json[] = item.commandActions ?? [], a = acts.length === 1 ? acts[0]! : {}, output = String(item.aggregatedOutput ?? '').replace(/\x1b\[[\d;]*m/g, '').trim()
      const [name, arg] = a.type === 'read' ? ['Read', shortPath(String(a.path ?? a.name), folder)] : a.type === 'search' ? ['Search', a.query ?? a.command] : a.type === 'listFiles' ? ['LS', a.path ?? '.'] : ['Command', commandOf(item)]
      return [{ t: 'tool', name, arg: clip(first(String(arg)), 160), result: outcome(item, output), output: output ? clip(output, 60_000) : undefined }]
    }
    // Until it is allowed, the change is shown with the request.
    case 'fileChange': return item.status === 'inProgress' ? [] : changeBlocks(item, folder)
    case 'mcpToolCall': case 'dynamicToolCall': {
      const parts: Json[] = item.result?.content ?? item.contentItems ?? [], output = item.error?.message ?? parts.map((c) => c.text ?? '').filter(Boolean).join('\n')
      const arg = Object.values(item.arguments ?? {}).find((v) => typeof v === 'string' && v.trim()) ?? ''
      return [{ t: 'tool', name: [item.server ?? item.namespace, item.tool].filter(Boolean).join(' ').replaceAll('_', ' '), arg: clip(first(String(arg)), 160), result: outcome(item, output), output: output || undefined }]
    }
    case 'webSearch': return [{ t: 'tool', name: 'WebSearch', arg: clip(String(item.query || item.action?.url || ''), 160), result: 'Done' }]
    case 'imageView': return [{ t: 'tool', name: 'Read', arg: shortPath(String(item.path), folder), result: 'Done' }]
    case 'imageGeneration': return item.savedPath && !item.failure ? [{ t: 'sent', files: [String(item.savedPath)], text: clip(first(String(item.revisedPrompt ?? '')), 160) || undefined }] : [{ t: 'tool', name: 'Image', arg: clip(first(String(item.revisedPrompt ?? '')), 160), result: item.failure ? 'Failed' : 'Running' }]
    case 'collabAgentToolCall': return item.prompt ? [{ t: 'tool', name: 'Agent', arg: clip(first(item.prompt), 160), result: item.status === 'failed' ? 'Failed' : item.status === 'inProgress' ? 'Running' : 'Done' }] : []
    case 'exitedReviewMode': return [{ t: 'p', text: String(item.review ?? '') }]
    case 'reasoning': case 'hookPrompt': case 'functionCallOutput': case 'subAgentActivity': case 'sleep': case 'enteredReviewMode': case 'contextCompaction': return []
    default: return [{ t: 'unknown', kind: String(item.type ?? 'content'), text: clip(JSON.stringify(item, null, 2), 4000) }]
  }
}

const bytes = new TextEncoder(), chars = new TextDecoder()
/** Codex keeps which part of a message was pasted, counted in bytes. */
function spans(text: string, elements?: Json[]): string {
  const pasted = (elements ?? []).filter((e) => /^\[Pasted/.test(e.placeholder ?? '')), raw = bytes.encode(text)
  let at = 0, out = ''
  for (const { byteRange: { start, end } } of pasted) { out += chars.decode(raw.slice(at, start)) + mark(chars.decode(raw.slice(start, end))); at = end }
  return out + chars.decode(raw.slice(at))
}
export function textInput(text: string): Json {
  let at = 0
  const all = pieces(text), size = (t: string) => bytes.encode(t).length
  return { type: 'text', text: plain(text), text_elements: all.flatMap((p, i) => { const start = at; at += size(p.text); return p.pasted ? [{ byteRange: { start, end: at }, placeholder: `[Pasted text #${i + 1}, ${lineCount(p.text)} lines]` }] : [] }) }
}
/** What the user sent. A picture stands as the path of its file, as in the messages Muntin sends to Claude. */
export const said = (item: Json): string => (item.content ?? []).map((c: Json) => (c.type === 'text' ? spans(c.text, c.text_elements) : c.type === 'localImage' ? c.path : c.type === 'skill' || c.type === 'mention' ? '' : '')).filter(Boolean).join('\n')

/** One turn of Codex as Muntin's messages: what was asked, then everything that came of it. */
export function toTurns(t: CodexTurn, folder: string): LiveTurn[] {
  const out: Turn[] = [], at = t.startedAt ? t.startedAt * 1000 : undefined, end = t.completedAt ? t.completedAt * 1000 : undefined
  for (const item of t.items) {
    const when = item.startedAtMs ?? at
    if (item.type === 'userMessage') {
      const text = said(item), images = (item.content ?? []).flatMap((c: Json) => (c.type === 'image' && /^data:image\//.test(c.url ?? '') ? [c.url] : []))
      if (text || images.length) out.push({ id: item.id, role: 'user', blocks: blocksOf(text), images, at: when, end: when })
      continue
    }
    // A command that the user ran with `!`.
    if (item.type === 'commandExecution' && item.source === 'userShell') {
      out.push({ id: item.id, role: 'user', blocks: [{ t: 'p', text: `! ${commandOf(item)}` }], at: when, end: when })
      if (item.status !== 'inProgress') out.push({ id: `${item.id} out`, role: 'note', blocks: [{ t: 'p', text: clip(String(item.aggregatedOutput ?? '').replace(/\x1b\[[\d;]*m/g, '').trim() || (item.exitCode ? 'It failed without a message' : 'No output'), 4000) }], at: when })
      continue
    }
    if (item.type === 'contextCompaction') { out.push({ id: item.id, role: 'note', blocks: [{ t: 'p', text: 'Earlier messages were summarized to free up context' }], at: when, compact: true }); continue }
    const add = blocks(item, folder)
    if (!add.length) continue
    const last = out.at(-1)
    if (last?.role === 'claude') { last.blocks.push(...add); last.end = item.completedAtMs ?? last.end }
    else out.push({ id: `${t.id} ${out.length}`, role: 'claude', blocks: add, at: when, end: item.completedAtMs ?? end ?? when })
  }
  if (t.status === 'interrupted') out.push({ id: `${t.id} end`, role: 'note', blocks: [{ t: 'p', text: 'You stopped this reply' }], at: end })
  if (t.status === 'failed') out.push({ id: `${t.id} end`, role: 'note', blocks: [{ t: 'p', text: reason(t.error) }], at: end })
  return out.map((x) => new LiveTurn(x))
}

/** Why a reply failed, in words that say what to do where that is known. */
export function reason(e?: Json | null): string {
  if (e?.codexErrorInfo === 'unauthorized') return 'Codex needs you to sign in again. Then send your message once more.'
  let text = String(e?.message ?? '').trim()
  // Some errors arrive as the server's raw answer.
  try { const j = JSON.parse(text); text = j.error?.message ?? j.detail ?? j.message ?? text } catch { /* Already a sentence. */ }
  if (/\bmodel\b.*\bnot supported\b/.test(text)) text += ' Right-click the session to choose another model, or change the default in Settings > Codex.'
  return text || 'The reply stopped with an error.'
}
export const filesOf = (turns: CodexTurn[], folder: string): string[] => [...new Set(turns.flatMap((t) => t.items.filter((i) => i.type === 'fileChange' && i.status === 'completed').flatMap((i) => i.changes.map((c: Json) => shortPath(String(c.path), folder)))))]

/** Muntin's names for what Codex may do by itself. */
export const access = {
  'no-edits': { approvalPolicy: 'never', sandboxPolicy: { type: 'readOnly', networkAccess: false } },
  'read-only': { approvalPolicy: 'on-request', sandboxPolicy: { type: 'readOnly', networkAccess: false } },
  auto: { approvalPolicy: 'on-request', sandboxPolicy: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } },
  'full-access': { approvalPolicy: 'never', sandboxPolicy: { type: 'dangerFullAccess' } },
} as const
export function modeOf(policy: unknown, sandbox: Json | undefined): string {
  const hit = Object.entries(access).find(([, a]) => a.approvalPolicy === policy && a.sandboxPolicy.type === sandbox?.type)
  return hit?.[0] ?? 'custom'
}

// What an MCP server asks

/** The fields of a form as questions. Null when one of them is of a kind that isn't known. */
export function formQuestions(schema: Json | undefined): Question[] | null {
  const need: string[] = schema?.required ?? [], out: Question[] = []
  for (const [key, f] of Object.entries<Json>(schema?.properties ?? {})) {
    const many = f.type === 'array', from = many ? (f.items ?? {}) : f
    const options = f.type === 'boolean' ? [{ label: 'Yes' }, { label: 'No' }]
      : (from.oneOf ?? from.anyOf)?.map((o: Json) => ({ label: String(o.title ?? o.const) })) ?? from.enum?.map((v: unknown, i: number) => ({ label: String(from.enumNames?.[i] ?? v) }))
    if (!options && !['string', 'number', 'integer'].includes(f.type)) return null
    const name = String(f.title || key), title = out.some((q) => q.question === name) ? `${name} (${key})` : name
    const usual = f.default === undefined ? '' : `Usually ${f.type === 'boolean' ? (f.default ? 'Yes' : 'No') : [f.default].flat().join(', ')}`
    out.push({ question: title, options: options ?? [], closed: !!options, optional: !need.includes(key), hint: [f.description, usual].filter(Boolean).join('. ') || undefined, ...(many && { multiSelect: true }), ...(!options && f.type !== 'string' && { number: f.type === 'integer' ? 'whole' : 'any' }) })
  }
  return out
}
/** The answers in the form's own terms. Throws with what to correct. */
export function formContent(schema: Json, answers: Record<string, string>): Json {
  const out: Json = {}, all = Object.entries<Json>(schema.properties ?? {}), questions = formQuestions(schema) ?? []
  all.forEach(([key, f], i) => {
    const q = questions[i]!, said = answers[q.question]?.trim()
    if (!said) return
    const many = f.type === 'array', from = many ? (f.items ?? {}) : f, list: Json[] | undefined = from.oneOf ?? from.anyOf
    const value = (label: string) => (list ? list.find((o) => String(o.title ?? o.const) === label)?.const : from.enum ? from.enum[q.options.findIndex((o) => o.label === label)] : label)
    // Labels can hold commas themselves.
    if (many) out[key] = q.options.filter((o) => `, ${said}, `.includes(`, ${o.label}, `)).map((o) => value(o.label))
    else if (f.type === 'boolean') out[key] = said === 'Yes'
    else if (f.type === 'number' || f.type === 'integer') {
      const n = Number(said)
      if (!Number.isFinite(n) || (f.type === 'integer' && !Number.isInteger(n))) throw `“${q.question}” needs a ${f.type === 'integer' ? 'whole ' : ''}number.`
      out[key] = n
    } else out[key] = value(said)
  })
  return out
}

/** A server's failure without the program's own type names. */
export function mcpError(e: string): string {
  const text = e.replace(/^(MCP client for `[^`]*` failed to start: )?(MCP startup failed: )?/, ''), inner = /Client error: (.+?)(?:, when |$)/s.exec(text)?.[1]
  return clip(first(inner ?? text), 220)
}
