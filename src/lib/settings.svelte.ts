import { viewOf } from './claude'
import type { Zone } from './hover'
import type { News, Work } from './manager'
import type { Tree } from './layout'
import type { FontName, ThemeName } from './themes'
import type { Agent, Cell, NoticeKind, Options, SideTab, Todo } from './types'

/** Muntin's own settings, kept on this computer. */
const defaults = {
  theme: 'system' as 'system' | 'light' | 'dark',
  palette: 'muntin' as ThemeName,
  font: 'hanken' as FontName,
  textSize: 16,
  motion: 'on' as 'on' | 'off',
  /** Let Claude use the window: skills and tools for sessions that Muntin starts. */
  tools: true,
  /** Let Claude start sessions in Anthropic's cloud, how many may work at once, and the folders where it needn't ask. */
  cloud: false,
  cloudMost: 2,
  cloudFolders: [] as string[],
  pinned: [] as string[],
  prompts: [] as { name: string; text: string }[],
  workspaces: [] as { name: string; tree: Tree; cells: (Cell | null)[] }[],
  /** The session that passes work on to the others, what the user added to its instructions, and what it gave out. */
  manager: '',
  managerNotes: '',
  workFolded: false,
  /** What it is told about where `news` has no closer choice. `given`: only what it passed on. */
  managerReports: 'all' as 'all' | 'important' | 'given' | 'off',
  news: [] as News[],
  work: [] as Work[],
  /** Folders that were renamed or moved, and where they are now. */
  moved: {} as Record<string, string>,
  /** What to show when Muntin opens. */
  launch: 'choose' as 'choose' | 'last',
  /** What happens to Claude Code's sessions when the window closes. */
  closing: 'finish' as 'finish' | 'stop',
  /** Where the side bar is, the tab that is open in it, and how wide that tab is. */
  rail: 'left' as 'left' | 'right' | 'off',
  side: 'open' as SideTab | '',
  sideWidth: 270,
  /** Whether the list of tabs stays, or comes down when the pointer is near. */
  tabBar: 'hover' as 'hover' | 'always',
  agentSide: 'right' as 'right' | 'left' | 'off',
  options: {} as Record<string, Options>,
  /** New names of sessions that Claude Code doesn't have yet, because it was busy. */
  names: {} as Record<string, string>,
  todos: [] as Todo[],
  /** `small` also covers any layout with three panes or more. */
  hover: 'small' as 'small' | 'always' | 'off',
  /** Where in a pane the pointer has to rest, and how large the middle is, as a percentage. */
  hoverZone: 'middle' as Zone,
  hoverSize: 60,
  hoverDelay: 450,
  /** How long the pointer rests beside an enlarged pane before it closes. Below zero it stays. */
  leaveDelay: 220,
  /** That far from the pane still counts as on it. */
  leaveMargin: 20,
  /** Resting on a tab shows what is in it. */
  tabLook: true,
  /** How many days the token history shows. */
  historyDays: 14 as 7 | 14 | 30,
  maxAwake: 6,
  /** Minutes without work after which a session that isn't on screen sleeps. 0 is never. */
  restAfter: 60,
  /** Show Codex sessions, when Codex is installed. */
  codex: true,
  /** What a new session runs on. */
  agent: 'claude' as Agent,
  /** Show the sessions to phones that were added, over Tailscale. */
  phone: false,
  /** Notify those phones. The page then needs HTTPS, and with it a public certificate. */
  phoneAlerts: false,
  /** Flash the taskbar button for a notice while another window is in front. */
  flash: false,
  /** Look for a new version every four hours and download it. */
  update: true,
  popups: { needs: true, reply: true, done: true, failed: true, conflict: true, limit: true, note: true } as Record<NoticeKind, boolean>,
}
const KEY = 'muntin.settings'
export const hoverDefaults = { hover: defaults.hover, hoverZone: defaults.hoverZone, hoverSize: defaults.hoverSize, hoverDelay: defaults.hoverDelay, leaveDelay: defaults.leaveDelay, leaveMargin: defaults.leaveMargin }
function load(): typeof defaults {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { ...defaults, ...saved, popups: { ...defaults.popups, ...saved.popups } }
  } catch { return structuredClone(defaults) }
}
export const prefs = $state(load())
/** The app also keeps most of them in a file. */
export const onSave = { run: () => {} }
/** The setting for phones was changed. */
export const onPhone = { run: () => {} }
// Another window of Muntin saved something. Without this, the next save here would undo it.
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) Object.assign(prefs, load()) })
export const savePrefs = () => { localStorage.setItem(KEY, JSON.stringify(prefs)); onSave.run() }

/** Choices for a single session, passed when it starts. */
export const sessionChoices = {
  model: [['', 'Default'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']],
  effort: [['', 'Default'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high'], ['max', 'Max']],
  mode: [['', 'Default'], ['manual', 'Ask first'], ['acceptEdits', 'Accept edits'], ['plan', 'Plan only'], ['auto', 'Auto']],
} as const

/** The same for Codex. Its models and efforts are what the account can use. */
export const codexChoices = $state<Record<'model' | 'effort' | 'mode', [string, string][]>>({
  model: [['', 'Default']], effort: [['', 'Default']],
  mode: [['', 'Default'], ['no-edits', 'No edits'], ['read-only', 'Ask before edits'], ['auto', 'Edit this folder'], ['full-access', 'Full access']],
})
export const codexCommands = [['/compact', 'Summarize to free up context'], ['/clear', 'Start with an empty context'], ['/rewind', 'Go back to an earlier point'], ['/review', 'Review uncommitted changes'], ['/branch', 'Try another direction in a copy'], ['/skills', 'Use, turn on or turn off skills'], ['/mcp', 'See and sign in to MCP servers']].map(([name, does]) => ({ name: name!, does: does!, run: { type: true } as const }))

/** Checked with Claude Code 2.1.354. */
export const haikuPlans = 'Claude Code plans with Sonnet when Haiku is chosen.'

/** In your own settings file, Claude Code keeps effort for each model and ignores one for all of them. Checked with 2.1.354. */
export const effortModels = [['claude-fable-5-2', 'Fable 5.2'], ['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5']] as const

/** Claude Code's defaults with a control here. `key` is the name in its settings.json, and `null` leaves it to Claude Code. */
export type Json = string | number | boolean | null | { [k: string]: Json }
export type ClaudeSetting = { key: string; label: string; slash?: string; note: string; choices?: [Json, string][]; everywhere?: true }
export const claudeSettings: ClaudeSetting[] = [
  { key: 'model', label: 'Model', slash: '/model', note: 'For new sessions.', choices: [[null, 'Default'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']] },
  { key: 'effortLevel', label: 'Effort', slash: '/effort', note: 'Higher effort thinks longer and uses more of your limit.', choices: [[null, 'Default'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high']] },
  { key: 'permissions.defaultMode', label: 'Permissions', slash: '/permissions', note: 'What Claude can do before it asks you.', choices: [[null, 'Default'], ['default', 'Ask first'], ['acceptEdits', 'Accept edits'], ['plan', 'Plan only'], ['auto', 'Auto']] },
  { key: 'language', label: 'Reply language', note: 'Such as Korean. Leave it empty for Claude Code’s default.' },
  { key: 'outputStyle', label: 'Output style', slash: '/output-style', note: 'How Claude writes its replies.', choices: [[null, 'Default'], ['Proactive', 'Proactive'], ['Concise', 'Concise'], ['Explanatory', 'Explanatory'], ['Learning', 'Learning']] },
  { key: 'autoMemoryEnabled', label: 'Auto memory', slash: '/memory', note: 'Lets Claude save notes for later sessions.', choices: [[null, 'Default (on)'], [true, 'On'], [false, 'Off']] },
  // Claude Code ignores this one in a folder's files.
  { key: 'remoteControlAtStartup', everywhere: true, label: 'Remote Control', note: 'Connects every new session, so you can continue it on your phone or at claude.ai/code.', choices: [[null, 'Default'], [true, 'On'], [false, 'Off']] },
  { key: 'attribution', label: 'Credit Claude in Git', note: 'The lines that Claude Code adds to commits and pull requests.', choices: [[null, 'Default (on)'], [{ commit: '', pr: '', sessionUrl: false }, 'Leave out']] },
  { key: 'cleanupPeriodDays', label: 'Keep conversations', note: 'Claude Code deletes conversations that you haven’t used for longer than this. They can’t be brought back.', choices: [[null, 'Default (30 days)'], [90, '90 days'], [365, '1 year'], [3650, '10 years']] },
]

export type SlashAction = { insert: string } | { settings: string } | { monitor: 'usage' } | { sessions: true } | { type: true }
export const slashCommands: { name: string; does: string; run: SlashAction }[] = [
  ...claudeSettings.flatMap((s) => (s.slash ? [s as ClaudeSetting & { slash: string }] : [])).map((s) => ({ name: s.slash, does: `Change ${s.label.toLowerCase()}`, run: viewOf(s.slash) ? { type: true as const } : { settings: s.key } })),
  { name: '/config', does: 'Open settings', run: { settings: 'claude' } },
  { name: '/usage', does: 'Show limits and context', run: { monitor: 'usage' } },
  { name: '/resume', does: 'Find another session', run: { sessions: true } },
  { name: '/compact', does: 'Summarize to free up context', run: { type: true } },
  { name: '/clear', does: 'Start with an empty context', run: { type: true } },
  { name: '/rewind', does: 'Go back to an earlier point', run: { type: true } },
  { name: '/remote-control', does: 'Continue this session on your phone', run: { type: true } },
  { name: '/muntin:split', does: 'Divide a task into parallel sessions', run: { type: true } },
  { name: '/muntin:handoff', does: 'Continue in a fresh session with a brief', run: { type: true } },
  { name: '/muntin:tour', does: 'Walk through the changes step by step', run: { type: true } },
  { name: '/init', does: 'Create a CLAUDE.md', run: { type: true } },
  ...([
    ['/code-review', 'Review the changes for bugs'],
    ['/simplify', 'Clean up the changed code'],
    ['/security-review', 'Check the changes for security problems'],
    ['/plan', 'Plan before editing'],
    ['/goal', 'Keep working until something is true'],
    ['/btw', 'Ask a side question'],
    ['/branch', 'Try another direction in a copy'],
    ['/fork', 'Continue a copy in the background'],
    ['/subtask', 'Give an agent a task with this context'],
    ['/background', 'Move this session to the background'],
    ['/tasks', 'See work in the background'],
    ['/loop', 'Repeat a prompt'],
    ['/schedule', 'Run tasks in the cloud on a schedule'],
    ['/context', 'Show what fills the context'],
    ['/autocompact', 'Choose when to summarize'],
    ['/recap', 'One line on where things stand'],
    ['/diff', 'Show uncommitted changes'],
    ['/copy', 'Copy the last reply'],
    ['/export', 'Save the conversation'],
    ['/rename', 'Name this session'],
    ['/add-dir', 'Let Claude use another folder'],
    ['/cd', 'Move to another folder'],
    ['/fast', 'Turn fast mode on or off'],
    ['/mcp', 'Manage MCP servers'],
    ['/skills', 'List skills'],
    ['/plugin', 'Manage plugins'],
    ['/reload-plugins', 'Load plugin changes'],
    ['/hooks', 'List hooks'],
    ['/sandbox', 'Sandbox settings'],
    ['/chrome', 'Claude in Chrome settings'],
    ['/ide', 'Connect to an editor'],
    ['/status', 'Version, account and connections'],
    ['/doctor', 'Check the setup'],
    ['/insights', 'Report on your sessions'],
    ['/changelog', 'What is new in Claude Code'],
    ['/feedback', 'Send feedback to Anthropic'],
    ['/login', 'Sign in'],
    ['/logout', 'Sign out'],
    ['/help', 'Help'],
  ] as const).map(([name, does]) => ({ name, does, run: { type: true } as const })),
]
