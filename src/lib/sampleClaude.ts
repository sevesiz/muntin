/** Stands in for Claude Code's answers in the browser preview. */
const off = new Set(['linear']), allowed = [['allow', 'projectSettings', 'Bash(npm test:*)'], ['allow', 'localSettings', 'Bash(git status)'], ['deny', 'userSettings', 'Read(.env)']] as [string, string, string][]
const files: Record<string, string> = { user: 'userSettings', shared: 'projectSettings', folder: 'localSettings' }
let own = [{ id: 'frontend-design@anthropic-plugin-directory', version: '1.1.1', scope: 'user', enabled: true, description: 'Frontend design skill for UI work' }, { id: 'cc-plugin-verbs@builtin', scope: 'user', enabled: true, displayName: 'Spinner verbs', summary: 'The words beside the spinner' }]
const offers = [['frontend-design', 'Frontend design skill for UI work'], ['playwright', 'Browser tests with Playwright'], ['superpowers', 'Planning, debugging and collaboration skills'], ['github', 'Issues and pull requests on GitHub']].map(([name, does]) => ({ id: `${name}@anthropic-plugin-directory`, name: name!, does: does!, from: 'anthropic-plugin-directory' }))
const effort = { supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] }
const answers: Record<string, () => unknown> = {
  initialize: () => ({
    models: [{ value: 'default', displayName: 'Default (recommended)', description: 'Currently Opus 5.6', ...effort }, { value: 'opus', displayName: 'Opus', description: 'For complex work and everyday tasks', ...effort }, { value: 'sonnet', displayName: 'Sonnet', description: 'Most efficient for simpler tasks', ...effort }, { value: 'haiku', displayName: 'Haiku', description: 'Fastest for quick answers', ...effort }],
    commands: [{ name: 'release', description: 'Prepare a release with its notes' }, { name: 'code-review', description: 'Review the changes for bugs' }],
  }),
  get_context_usage: () => ({
    skills: { skillFrontmatter: [{ name: 'release', source: 'projectSettings', tokens: 24 }, { name: 'frontend-design', source: 'plugin', pluginName: 'frontend-design', tokens: 90 }, { name: 'code-review', source: 'built-in', tokens: 358 }] },
  }),
  get_hooks_listing: () => ({ events: [{ name: 'PostToolUse', summary: 'After tool execution' }], hooks: [{ event: 'PostToolUse', matcher: 'Edit|Write', commandText: 'npx prettier --write', sourceLabel: 'Project settings' }] }),
  get_status: () => ({ sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.358' }, { label: 'Session ID', value: '' + 1 }, { label: 'cwd', value: '~/dev/atlas-api' }] }, { title: 'Environment', rows: [{ label: 'Model', value: 'claude-opus-5-6' }, { label: 'Setting sources', value: 'User settings, Shared project settings' }] }] }),
  list_permission_rules: () => ({ state: { rules: allowed.map(([behavior, source, rule]) => ({ behavior, source, rule, editability: 'persistent' })) } }),
  mcp_status: () => ({ mcpServers: [['github', 'connected'], ['postgres', 'failed'], ['linear', 'needs-auth'], ['notes', 'connected']].map(([name, status]) => ({ name, status: off.has(name!) && name !== 'linear' ? 'disabled' : status, scope: 'user', error: status === 'failed' ? 'Connection refused' : undefined, config: { command: name }, tools: status === 'connected' ? [{ name: 'search', description: 'Search it' }, { name: 'read', description: 'Read one' }] : [] })) }),
}
export const sampleClaude = {
  ask_claude: ({ ask }: any) => { if (ask.turn) off[ask.turn[1] ? 'delete' : 'add'](ask.turn[0]); return { answers: ask.asks.map((a: string) => ({ ok: answers[a]!() })), untrusted: false, unapproved: ask.servers ? ['shared-db'] : [] } },
  claude_plugins: ({ more }: any) => (more ? { offers, places: [{ name: 'anthropic-plugin-directory', source: 'github', repo: 'anthropics/claude-plugins-official' }] } : own),
  change_plugin: ({ act, id }: any) => { if (act === 'install') own = [...own, { id, version: '1.0.0', scope: 'user', enabled: true, description: offers.find((o) => o.id === id)?.does ?? '' }]; else if (act === 'uninstall') own = own.filter((p) => p.id !== id); else own = own.map((p) => (p.id === id ? { ...p, enabled: act === 'update' ? p.enabled : act === 'enable' } : p)); return null },
  mcp_sign_in: () => null,
  memory_files: () => [{ path: 'README.md', kind: 'This folder', size: 1500 }],
  change_rule: ({ place, list, rule, add }: any) => { const i = allowed.findIndex((r) => r[0] === list && r[2] === rule); if (add) allowed.push([list, files[place]!, rule]); else if (i >= 0) allowed.splice(i, 1); return null },
}
