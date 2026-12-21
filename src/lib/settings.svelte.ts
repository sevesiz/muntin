import type { Tree } from './layout'
import type { FontName, ThemeName } from './themes'
import type { Cell, NoticeKind, Options, Todo } from './types'

/** Muntin's own settings, kept on this computer. */
const defaults = {
  theme: 'system' as 'system' | 'light' | 'dark',
  palette: 'muntin' as ThemeName,
  font: 'hanken' as FontName,
  textSize: 16,
  motion: 'on' as 'on' | 'off',
  /** Let Claude use the window: skills and tools for sessions that Muntin starts. */
  tools: true,
  pinned: [] as string[],
  prompts: [] as { name: string; text: string }[],
  workspaces: [] as { name: string; tree: Tree; cells: (Cell | null)[] }[],
  agentSide: 'right' as 'right' | 'left' | 'off',
  options: {} as Record<string, Options>,
  todos: [] as Todo[],
  hover: 'small' as 'small' | 'always' | 'off',
  hoverDelay: 450,
  maxAwake: 6,
  popups: { needs: true, reply: true, done: true, failed: true, conflict: true, limit: true, note: true } as Record<NoticeKind, boolean>,
}
const KEY = 'muntin.settings'
function load(): typeof defaults {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { ...defaults, ...saved, popups: { ...defaults.popups, ...saved.popups } }
  } catch { return structuredClone(defaults) }
}
export const prefs = $state(load())
export const savePrefs = () => localStorage.setItem(KEY, JSON.stringify(prefs))

/** Choices for a single session, passed when it starts. */
export const sessionChoices = {
  model: [['', 'Default'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']],
  effort: [['', 'Default'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high'], ['max', 'Max']],
  mode: [['', 'Default'], ['manual', 'Ask first'], ['acceptEdits', 'Accept edits'], ['plan', 'Plan only'], ['auto', 'Auto']],
} as const

/** Checked with Claude Code 2.1.354. */
export const haikuPlans = 'Claude Code plans with Sonnet when Haiku is chosen.'

/** Claude Code settings with a control here. `key` is the name in settings.json. */
export const claudeSettings = [
  { key: 'model', label: 'Model', slash: '/model', note: 'Used for new sessions.', options: ['Default', 'Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'] },
  { key: 'effortLevel', label: 'Effort', slash: '/effort', note: 'Higher effort thinks longer and uses more of your limit.', options: ['low', 'medium', 'high', 'xhigh'] },
  { key: 'permissions.defaultMode', label: 'Permission mode', slash: '/permissions', note: 'What Claude can do before it asks you.', options: ['default', 'acceptEdits', 'plan', 'auto'] },
  { key: 'outputStyle', label: 'Output style', slash: '/output-style', note: 'How Claude writes its replies.', options: ['Default', 'Concise', 'Explanatory', 'Learning'] },
  { key: 'autoMemoryEnabled', label: 'Auto memory', slash: '/memory', note: 'Lets Claude save notes for later sessions.', options: ['On', 'Off'] },
] as const

class ClaudeConfig {
  user = $state<Record<string, string>>({ model: 'Opus 5.6', effortLevel: 'high', 'permissions.defaultMode': 'default', outputStyle: 'Default', autoMemoryEnabled: 'On' })
  folders = $state<Record<string, Record<string, string>>>({})
  own = (folder: string | null, key: string) => (folder ? this.folders[folder]?.[key] : this.user[key])
  value = (folder: string | null, key: string) => this.own(folder, key) ?? this.user[key]!
  set(folder: string | null, key: string, value: string) {
    if (folder) this.folders[folder] = { ...this.folders[folder], [key]: value }
    else this.user[key] = value
  }
  reset(folder: string, key: string) { delete this.folders[folder]?.[key] }
}
export const claude = new ClaudeConfig()

export type SlashAction = { insert: string } | { settings: string } | { monitor: 'usage' } | { sessions: true } | { type: true }
export const slashCommands: { name: string; does: string; run: SlashAction }[] = [
  ...claudeSettings.map((s) => ({ name: s.slash, does: `Change ${s.label.toLowerCase()}`, run: { settings: s.key } })),
  { name: '/config', does: 'Open settings', run: { settings: '' } },
  { name: '/usage', does: 'Show limits and context', run: { monitor: 'usage' } },
  { name: '/resume', does: 'Find another session', run: { sessions: true } },
  { name: '/compact', does: 'Summarize to free up context', run: { type: true } },
  { name: '/clear', does: 'Start with an empty context', run: { type: true } },
  { name: '/rewind', does: 'Go back to an earlier point', run: { type: true } },
  { name: '/muntin:split', does: 'Divide a task into parallel sessions', run: { type: true } },
  { name: '/muntin:handoff', does: 'Continue in a fresh session with a brief', run: { type: true } },
  { name: '/muntin:tour', does: 'Walk through the changes step by step', run: { type: true } },
  { name: '/init', does: 'Create a CLAUDE.md', run: { type: true } },
]
