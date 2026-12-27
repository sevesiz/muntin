import type { Choices } from './menus'

export type Block =
  | { t: 'p'; text: string; pasted?: true }
  | { t: 'list'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'code'; lang: string; text: string }
  | { t: 'diff'; file: string; lines: [' ' | '+' | '-', string][]; failed?: string }
  | { t: 'tool'; name: string; arg: string; result: string; output?: string; /** Pictures that came back, as data addresses. */ images?: string[] }
  | { t: 'ask'; command: string; reason: string; answer?: 'once' | 'always' | 'denied'; noAlways?: boolean; /** Allowing it does something on this computer's screen. */ here?: boolean }
  | { t: 'question'; questions: Question[] }
  | { t: 'plan'; text: string; auto?: boolean }
  /** Files that the agent sent to the user. */
  | { t: 'sent'; files: string[]; text?: string; failed?: string }
  | { t: 'unknown'; kind: string; text: string }

export type Question = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string; preview?: string }[]; /** Can be left empty. */ optional?: boolean; /** Only the options count, no answer of one's own. */ closed?: boolean; hint?: string; number?: 'any' | 'whole' }
/** The user's reply to a question or a plan. */
export type Reply = { answers: Record<string, string> } | { mode: 'auto' | 'acceptEdits' | 'default' } | { no: string }

export type Turn = { id: string; role: 'user' | 'claude' | 'note'; blocks: Block[]; images?: string[]
  /** When it was written, and when the last part of it was. */
  at?: number; end?: number
  /** Marks where Claude Code summarized the conversation. */
  compact?: boolean }
export type Status = 'running' | 'waiting' | 'idle'
export type Ask = { request: string; blocks: Block[]; rules?: unknown; input?: Record<string, unknown>; /** Asks to start a cloud session, so Muntin remembers the answer itself. */ cloud?: true }
export type Agent = 'claude' | 'codex'
export type Session = {
  /** Which program runs it. Without one, Claude Code does. */
  agent?: 'codex'
  /** A name that was chosen, which no list may replace. */
  named?: string
  id: string; title: string; folder: string; when: string; status: Status; turns: Turn[]
  /** Set on verification sessions: the session the excerpt came from. */
  source?: string
  /** Percent of the context window in use. */
  context: number
  /** A sleeping session is only a transcript on disk: no process, no memory. */
  awake: boolean
  mb: number
  files: string[]
  /** Set on agents: the session that started this one. Agents can be read, not written to. */
  parent?: string
  /** An agent's type, such as Explore. */
  kind?: string
  /** Set on an agent that works in Anthropic's cloud, and on a session that you opened there: its address, and how it is doing. */
  cloud?: { url: string; word: string }
  /** An agent that works now or finished minutes ago. */
  recent?: boolean
  model?: string
  effort?: string
  // The rest is only set when connected to Claude Code.
  path?: string
  modified?: number
  /** When the last message was written. Lists are in this order. */
  used?: number
  /** `elsewhere`: another terminal has this session open, so Muntin only reads it. */
  run?: 'off' | 'starting' | 'ready' | 'elsewhere'
  /** Why: another Muntin window has it, or the program that runs it doesn't answer (yet). Without this, it is a terminal. */
  away?: 'window' | 'slow' | 'stuck'
  /** The earlier version of Muntin that it still runs on, after an update that didn't stop it. */
  old?: string
  /** New options wait for the current work to finish. */
  restart?: boolean
  /** Not on disk yet. */
  fresh?: boolean
  /** A new session that is to run in Anthropic's cloud. */
  where?: 'cloud'
  /** Sent, but not in the transcript yet. */
  queued?: string[]
  /** How many of those Claude Code holds, because Claude is still busy. They can be taken back. */
  waiting?: number
  /** A permission request that Claude Code is holding open for Muntin's answer. */
  ask?: Ask
  /** More requests: agents can ask at the same time. */
  asks?: Ask[]
  /** When the request on show appeared. */
  askedAt?: number
  suggested?: Suggestion[]
  /** What the session itself is doing while a request is on show. */
  under?: Status
  /** What Claude Code shows as its permission mode now, such as `auto`. */
  mode?: string
  /** A command runs that can move to the background. */
  /** A command that it started goes on in the background. */
  behind?: boolean
  canBack?: boolean
  /** Why messages can't be sent: the terminal is waiting for a choice. */
  blocked?: string
  /** What has to be decided before Claude Code starts in this folder. */
  before?: Before
  /** The last message failed because Claude Code is signed out. */
  signedOut?: boolean
  unreadable?: boolean
  /** Full paths that came up in its work, the newest first. They say where a file is that it names. */
  places?: string[]
  /** Keeps its place on screen, with the message being typed, when a session goes on under another id. */
  view?: string
  /** Its folder no longer exists. */
  gone?: boolean
  /** Its address on claude.ai while Remote Control is on. */
  remote?: string
  /** The transcript has been read at least once. */
  loaded?: boolean
  /** Earlier messages exist that aren't loaded. */
  more?: boolean
}
/** Choices for one session. An empty one leaves it to Claude Code's own settings. */
export type Options = { model?: string; effort?: string; mode?: string; worktree?: boolean; name?: string }
/** A session that Claude offers to the user. */
export type Suggestion = { id: string; title: string; prompt: string; model?: string; worktree: boolean; on: boolean }
export type Todo = { id: string; folder: string; text: string; done: boolean; session?: string }

/** What the window asks of Claude Code. Without one, the store plays back sample data. */
/** `root`: the folder that a yes counts for. `brings`: what it holds that can run without asking. */
export type Before = { trusted: boolean; root: string; brings: ('hooks' | 'rules' | 'servers')[]; servers: { name: string; what: string }[] }
export type Driver = {
  /** Answers what has to be decided before the start: the servers that may run, or null not to start. */
  begin(id: string, servers: string[] | null): void
  /** `now`: don't wait for the work that is going on. */
  send(id: string, text: string, images: string[], now?: boolean): void
  /** Hurries the messages that wait. */
  sendNow(id: string): void
  /** Takes back the messages that wait, and gives their words: none if they were read already, undefined if it can't be done now. */
  takeBack(id: string): Promise<string | undefined>
  answer(id: string, answer: 'once' | 'always' | 'denied'): void
  /** Answers a question or a plan. */
  respond(id: string, reply: Reply): void
  /** Next permission mode, as Shift+Tab does in Claude Code. */
  nextMode(id: string): void
  /** Moves the running command to the background. */
  background(id: string): void
  files(folder: string): Promise<string[]>
  /** Skills and commands that were added to the program that runs the session. */
  added(folder: string, agent?: Agent): Promise<{ name: string; does: string }[]>
  /** Keeps a copy of a dropped file and gives its path. */
  keep(file: File): Promise<string>
  verify(id: string, draft: VerifyDraft): void
  sleep(id: string): void
  stop(id: string): void
  signIn(id: string): void
  /** Its message box is there again, so no menu covers it. */
  boxed(id: string): boolean
  closeMenu(id: string): Promise<void>
  /** Opens the rewind menu at a message. */
  rewindTo(id: string, turn: string): Promise<Choices>
  rewind(id: string, turn: string, option: string): Promise<void>
  install(): void
  /** Makes a folder for a new session in Muntin's own folder, and returns where it is. */
  makeFolder(name: string): Promise<string>
  terminal(id: string): void
  /** Closes the terminal above the message box, and the menu in it. */
  closeCard(id: string): void
  copy(id: string): void
  /** Goes on here with a session of yours in the cloud. */
  bring(id: string): void
  /** Brings sessions here that another window has, or that are stuck. */
  takeOver(id: string): Promise<void>
  earlier(id: string): Promise<void>
  /** `beside` keeps what is open and splits. */
  create(folder: string, beside?: boolean, options?: Options, agent?: Agent): string
  /** Runs one of Claude Code's slash commands in the session. */
  command(id: string, text: string): void
  /** Also while it works. */
  rename(id: string, name: string): void
  setOptions(id: string, options: Options): void
  /** Moves sessions to this version of Muntin once nothing goes on in them. */
  renew(ids: string[]): void
  /** Flashes the taskbar button. */
  attention(urgent: boolean): void
  chooseFolder(agent?: Agent): void
  /** Asks for a folder and gives its path. */
  pickFolder(title: string): Promise<string | null>
  link(url: string): void
}
export type VerifyDraft = { source: string; excerpt: string; instruction: string; /** The project's instructions: CLAUDE.md, or AGENTS.md for Codex. */ claudeMd: boolean; memory: boolean; agent: Agent }
/** One model to ask, among several. */
export type Choice = { agent: Agent; model: string; name: string }

/** Work the agent did, as opposed to what it said. */
export const isWork = (b: Block) => b.t === 'tool' || b.t === 'diff' || b.t === 'ask'

/** The original text of a block, so copying never picks up screen wrapping. */
export function source(b: Block): string {
  switch (b.t) {
    case 'p': return b.text
    case 'list': return b.items.map((i) => `- ${i}`).join('\n')
    case 'table': return [b.head, b.head.map(() => '---'), ...b.rows].map((r) => `| ${r.join(' | ')} |`).join('\n')
    case 'code': return '```' + b.lang + '\n' + b.text + '\n```'
    case 'diff': return '```diff\n' + b.lines.map(([k, l]) => k + l).join('\n') + '\n```'
    case 'tool': return `${b.name}(${b.arg}): ${b.result}`
    case 'ask': return b.command
    case 'question': return b.questions.map((q) => q.question).join('\n')
    case 'plan': return b.text
    case 'sent': return [...b.files, b.text].filter(Boolean).join('\n')
    case 'unknown': return b.text
  }
}
export const turnText = (t: Turn) => t.blocks.filter((b) => t.role === 'user' || !isWork(b)).map(source).join('\n\n')

/** A small editor for files in one folder. */
export type FileCell = { kind: 'file'; folder: string; path: string; pick?: boolean; /** Markdown is shown as a page. */ read?: boolean; at?: { line?: number; note?: string; n: number } }
export type ChangesCell = { kind: 'changes'; folder: string }
export type MonitorKind = 'overview' | 'agents' | 'todo' | 'history' | 'usage' | 'activity' | 'files' | 'processes' | 'command'
export type Cell =
  | { kind: 'session'; id: string }
  | { kind: 'monitor'; view: Exclude<MonitorKind, 'command'> }
  | { kind: 'monitor'; view: 'command'; name: string; command: string; every: number; folder?: string; output?: string }
  | FileCell | ChangesCell

export type NoticeKind = 'needs' | 'reply' | 'done' | 'failed' | 'conflict' | 'limit' | 'note'
export type Notice = { id: string; kind: NoticeKind; session?: string; /** The permission request that it is about. */ request?: string; text: string; at: Date; read: boolean }

export const noticeLabel: Record<NoticeKind, string> = {
  needs: 'Needs your approval', reply: 'New reply', done: 'Task finished',
  failed: 'Something failed', conflict: 'Two sessions edit one file', limit: 'Usage limit is close', note: 'Message',
}
export const monitorLabel: Record<MonitorKind, string> = {
  overview: 'All sessions', agents: 'Agents', todo: 'To-do', history: 'Token history',
  usage: 'Usage', activity: 'Activity log', files: 'Changed files', processes: 'Processes', command: 'Custom command',
}
/** Dashboards that need no setup, in the order they are offered. */
export const monitorKinds = ['overview', 'agents', 'todo', 'files', 'usage', 'history', 'processes', 'activity'] as const
export type SideTab = 'open' | 'chat' | 'manager' | (typeof monitorKinds)[number]
export function cellKey(c: Cell): string {
  if (c.kind === 'session') return c.id
  if (c.kind === 'monitor') return c.view === 'command' ? `command:${c.name}` : c.view
  return `${c.kind}:${c.folder}`
}
/** What to call the one who answers. */
export const nameOf = (s?: Session) => (s?.agent === 'codex' ? 'Codex' : 'Claude')
export const base = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
