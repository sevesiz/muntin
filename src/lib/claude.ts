/** What Claude Code answers when `ask.rs` asks it, made ready for Muntin's windows. Checked with 2.1.358. */

export type View = 'model' | 'mcp' | 'plugins' | 'skills' | 'rules' | 'status' | 'hooks' | 'memory' | 'export'
const views: Record<string, View> = {
  '/model': 'model', '/effort': 'model', '/mcp': 'mcp', '/plugin': 'plugins', '/plugins': 'plugins', '/marketplace': 'plugins', '/skills': 'skills', '/permissions': 'rules', '/allowed-tools': 'rules',
  '/status': 'status', '/hooks': 'hooks', '/memory': 'memory', '/export': 'export',
}
/** The window for a command. With words behind it, a command does its work at once and needs none. `/context` has none either: its answer comes into the conversation, and only the session itself knows it. */
export const viewOf = (text: string): View | undefined => (Object.hasOwn(views, text.trim()) ? views[text.trim()] : undefined)

export type Answer = { ok?: any; error?: string }
export type Answers = { answers: Answer[]; untrusted: boolean; unapproved: string[] }
/** The answer, or the reason in words. An older Claude Code doesn't know every question. */
export function need(a: Answer | undefined): any {
  if (a && 'ok' in a && a.ok) return a.ok
  throw /unsupported|unknown/i.test(a?.error ?? '') || !a?.error ? 'This version of Claude Code doesn’t tell Muntin about this. Update it, or use the terminal.' : a.error
}
const list = (x: unknown): any[] => (Array.isArray(x) ? x : [])

export type Model = { value: string; name: string; does: string; efforts: string[] }
export const models = (init: any): Model[] => list(init.models).map((m) => ({ value: m.value === 'default' ? '' : String(m.value), name: String(m.displayName ?? m.value), does: String(m.description ?? ''), efforts: m.supportsEffort ? list(m.supportedEffortLevels).map(String) : [] }))

export type Server = { name: string; state: 'Failed' | 'Needs sign-in' | 'Waiting for your approval' | 'Connecting' | 'Connected' | 'Off'; error: string; from: string; at: string; tools: { name: string; does: string }[]; /** It signs in on a web page. */ web: boolean }
export const serverStates = ['Failed', 'Needs sign-in', 'Waiting for your approval', 'Connecting', 'Connected', 'Off'] as const
const states: Record<string, Server['state']> = { connected: 'Connected', failed: 'Failed', 'needs-auth': 'Needs sign-in', pending: 'Connecting', disabled: 'Off' }
const places: Record<string, string> = { user: 'All your folders', local: 'This folder, only you', project: 'Shared with the project', claudeai: 'claude.ai', plugin: 'Plugin', managed: 'Your organization', dynamic: 'Muntin' }
export function servers(status: any, unapproved: string[]): Server[] {
  const known = list(status.mcpServers).map((s): Server => ({
    name: String(s.name), state: states[s.status] ?? 'Connecting', error: s.status === 'failed' ? String(s.error ?? '') : '', from: places[s.source] ?? places[s.scope] ?? '',
    at: String(s.config?.url ?? [s.config?.command, ...list(s.config?.args)].filter(Boolean).join(' ')), tools: list(s.tools).map((t) => ({ name: String(t.name), does: String(t.description ?? '') })), web: !!s.config?.url || s.scope === 'claudeai',
  }))
  return [...known, ...unapproved.filter((n) => !known.some((k) => k.name === n)).map((name): Server => ({ name, state: 'Waiting for your approval', error: '', from: places.project!, at: '', tools: [], web: false }))]
}

export type Skill = { name: string; does: string; from: string; tokens: number; on: boolean; /** Skills of a plugin go on and off with it. */ fixed: boolean }
/** `off` is what the settings files say about each skill, the strongest file last. */
export function skills(usage: any, init: any, off: Record<string, unknown>[]): Skill[] {
  const said = new Map(list(init.commands).map((c) => [String(c.name), String(c.description ?? '')])), says = Object.assign({}, ...off) as Record<string, unknown>
  const out = list(usage.skills?.skillFrontmatter).map((s): Skill => ({
    name: String(s.name), does: said.get(s.name) ?? '', tokens: Number(s.tokens) || 0, on: says[s.name] !== 'off', fixed: !!s.pluginName,
    from: s.pluginName ? String(s.pluginName) : s.source === 'projectSettings' || s.source === 'localSettings' ? 'This folder' : s.source === 'userSettings' ? 'Yours' : 'Built in',
  }))
  // One that is off isn't in the answer.
  for (const [name, v] of Object.entries(says)) if (v !== 'on' && !out.some((s) => s.name === name)) out.push({ name, does: said.get(name) ?? '', from: v === 'off' ? 'Off' : 'Only when you ask', tokens: 0, on: v !== 'off', fixed: false })
  const order = ['This folder', 'Yours'], rank = (s: Skill) => (order.indexOf(s.from) + 1 || (s.from === 'Built in' ? 8 : s.from === 'Off' ? 9 : 5))
  return out.sort((a, b) => rank(a) - rank(b) || a.from.localeCompare(b.from) || a.name.localeCompare(b.name))
}

export type Rule = { list: 'allow' | 'ask' | 'deny'; rule: string; from: string; /** The settings file that Muntin can take it out of. */ place?: 'user' | 'shared' | 'folder' }
const ruleFiles: Record<string, [string, Rule['place']?]> = { userSettings: ['All your folders', 'user'], projectSettings: ['Shared with the project', 'shared'], localSettings: ['This folder, only you', 'folder'], policySettings: ['Your organization'] }
export const rules = (r: any): Rule[] => list(r.state?.rules).flatMap((x) => (['allow', 'ask', 'deny'].includes(x.behavior) ? [{ list: x.behavior, rule: String(x.rule), from: ruleFiles[x.source]?.[0] ?? 'Claude Code', place: x.editability === 'persistent' ? ruleFiles[x.source]?.[1] : undefined } satisfies Rule] : []))

/** What `/status` lists, without what is true only for the process that answered. */
export function status(r: any, own: { id: string; model?: string }): { title: string; rows: [string, string][] }[] {
  return list(r.sections).map((s) => ({ title: String(s.title ?? ''), rows: list(s.rows).flatMap((x): [string, string][] => {
    const label = String(x.label ?? ''), value = String(x.value ?? '')
    if (x.key === 'session_kind' || x.key === 'peer_address' || /^MCP servers$/.test(label) || !value) return []
    return [[label === 'cwd' ? 'Folder' : label, label === 'Session ID' ? own.id : label === 'Model' && own.model ? own.model : value]]
  }) })).filter((s) => s.rows.length)
}

export const short = (n: number) => (n < 1000 ? String(n) : n < 999_500 ? `${(n / 1000).toFixed(n < 99_950 ? 1 : 0).replace(/\.0$/, '')}k` : `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`)

export type Hook = { matcher: string; does: string; from: string }
export const hooks = (r: any): { event: string; about: string; hooks: Hook[] }[] => list(r.events).map((e) => ({
  event: String(e.name), about: String(e.summary ?? ''),
  hooks: list(r.hooks).filter((h) => h.event === e.name).map((h) => ({ matcher: String(h.matcher ?? ''), does: String(h.commandText ?? h.displayText ?? ''), from: String(h.sourceLabel ?? h.source ?? '') })),
}))

export type Plugin = { id: string; name: string; market: string; does: string; version: string; scope: string; on: boolean; builtin: boolean }
export const plugins = (all: unknown): Plugin[] => list(all).map((p) => {
  const id = String(p.id), at = id.lastIndexOf('@'), market = at > 0 ? id.slice(at + 1) : ''
  return { id, market, name: String(p.displayName ?? (at > 0 ? id.slice(0, at) : id)), does: String(p.summary ?? p.description ?? ''), version: p.version === 'unknown' ? '' : String(p.version ?? ''), scope: String(p.scope ?? 'user'), on: !!p.enabled, builtin: market === 'builtin' }
})
export type Offer = { id: string; name: string; does: string; from: string }
/** The best matches first: the name, then its start, then the words as they were typed. */
export function find(offers: Offer[], q: string, most = 60): Offer[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return offers.slice(0, most)
  const whole = words.join(' '), slug = words.join('-')
  const rank = (o: Offer) => { const n = o.name.toLowerCase(); return n === slug || n === whole ? 0 : n.startsWith(slug) ? 1 : n.includes(slug) ? 2 : o.does.toLowerCase().includes(whole) ? 3 : 4 }
  return offers.filter((o) => { const t = `${o.name} ${o.does} ${o.from}`.toLowerCase(); return words.every((w) => t.includes(w)) }).map((o) => [rank(o), o] as const).sort((a, b) => a[0] - b[0]).slice(0, most).map(([, o]) => o)
}
