/** What Claude can do with the window through the tools in src-tauri/src/tools.rs. All of it only changes the screen. */
import { activity } from './activity.ts'
import type { Session, Suggestion, Todo } from './types'

export type Window = {
  sessions: Session[]
  busy(s: Session): boolean
  showFile(folder: string, path: string, line?: number, note?: string): void
  openChanges(folder: string): void
  addTodos(items: Todo[]): void
  suggest(s: Session, list: Suggestion[]): void
  notify(kind: 'note', text: string, id?: string): void
}

/** The path within the folder, or null if it points outside. */
export function within(folder: string, path: string): string | null {
  const clean = (p: string) => p.replaceAll('\\', '/').replace(/\/+$/, '')
  const root = clean(folder)
  let p = clean(path)
  if (p.toLowerCase().startsWith(`${root.toLowerCase()}/`)) p = p.slice(root.length + 1)
  p = p.replace(/^(\.\/)+/, '')
  return !p || /^([a-z]:|\/|~)/i.test(p) || p.split('/').includes('..') ? null : p
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Does what Claude asked and returns the text it reads back. Throws a sentence that says what to change. */
export function runTool(w: Window, s: Session, name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'show_file': {
      const path = within(s.folder, str(args.path, 1000))
      if (!path) throw 'Give a path inside this session’s folder.'
      const line = Number(args.line)
      w.showFile(s.folder, path, Number.isInteger(line) && line > 0 ? line : undefined, str(args.note, 400) || undefined)
      return `${path} is open next to the conversation.`
    }
    case 'show_changes': w.openChanges(s.folder); return 'The changes are open next to the conversation.'
    case 'list_sessions': {
      const open = w.sessions.filter((x) => x.id !== s.id && (x.awake || x.status !== 'idle'))
      if (!open.length) return 'No other session is open.'
      return open.map((x) => [
        `${x.title} (${x.status === 'waiting' ? 'waiting for the user' : w.busy(x) ? 'working' : 'idle'}) in ${x.folder}`,
        activity(x).said && `  Last said: ${activity(x).said.replaceAll(/\s+/g, ' ').slice(0, 200)}`,
        x.files.length && `  Changed files: ${x.files.slice(0, 30).join(', ')}`,
      ].filter(Boolean).join('\n')).join('\n')
    }
    case 'add_todos': {
      const items = list(args.items).map((t) => str(t, 2000)).filter(Boolean).slice(0, 20)
      if (!items.length) throw 'Give at least one item.'
      w.addTodos(items.map((text) => ({ id: crypto.randomUUID(), folder: s.folder, text, done: false })))
      return `Added ${items.length} to the to-do list.`
    }
    case 'suggest_sessions': {
      const all = list(args.sessions).slice(0, 6).map((x) => x as Record<string, unknown>).flatMap((x): Suggestion[] => {
        const prompt = str(x?.prompt, 30_000)
        return prompt ? [{ id: crypto.randomUUID(), title: str(x.title, 80) || prompt.split('\n')[0]!.slice(0, 80), prompt, model: ['fable', 'opus', 'sonnet', 'haiku'].includes(x.model as string) ? (x.model as string) : undefined, worktree: x.worktree === true, on: true }] : []
      })
      if (!all.length) throw 'Give at least one session with a prompt.'
      w.suggest(s, all)
      return `The user sees ${all.length === 1 ? 'the suggestion' : `${all.length} suggestions`}. Nothing has started: they choose which to start.`
    }
    case 'notify': {
      const text = str(args.text, 400)
      if (!text) throw 'Give the text to show.'
      w.notify('note', text, s.id)
      return 'Shown.'
    }
  }
  throw `Muntin has no tool called ${name}.`
}
