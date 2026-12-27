import type { EditorState, Text } from '@codemirror/state'
import type { Answers } from './claude'
import { sampleClaude } from './sampleClaude'
import type { Json } from './settings.svelte'
import { store } from './store.svelte'

type Commands = {
  list_files: string[]
  find_files: { folder: string; path: string }[][]
  read_file: { text: string; modified: string; eol: 'lf' | 'crlf' | 'mixed'; bom: boolean }
  read_picture: ArrayBuffer
  write_file: string
  file_modified: string
  git_changes: { repo: boolean; branch: string; diff: string; untracked: string[]; cut: boolean }
  run_command: string
  search_sessions: { id: string; text: string }[]
  usage_history: Used[]
  read_config: ConfigFiles
  write_config: null
  ask_claude: Answers
  claude_plugins: any
  change_plugin: null
  mcp_sign_in: null
  change_rule: null
  memory_files: { path: string; kind: string; size: number }[]
}
export type ConfigFiles = Record<'user' | 'shared' | 'folder', Record<string, Json>>
export type Used = { day: string; folder: string; model: string; session: string; codex: boolean; replies: number; output: number; input: number; cached: number }
const live = '__TAURI_INTERNALS__' in window

export async function call<K extends keyof Commands>(name: K, args: Record<string, unknown>): Promise<Commands[K]> {
  if (live) return (await import('@tauri-apps/api/core')).invoke<Commands[K]>(name, args)
  return (sample[name] as (a: any) => any)(args)
}

/** An open file. It outlives the pane that shows it, so unsaved text is never lost by moving panes. */
export class Buffer {
  dirty = $state(false)
  /** The file changed on disk while there was unsaved text. */
  conflict = $state(false)
  error = $state('')
  eol = $state<'lf' | 'crlf' | 'mixed'>('lf')
  loaded = $state(0)
  text = ''
  modified = ''
  bom = false
  top = 0
  /** Same as `loaded`, but plain: while Svelte removes a view, `$state` still reads as its old value. */
  version = 0
  state?: EditorState
  saved?: Text
  constructor(readonly folder: string, readonly path: string) {}

  async load() {
    try {
      const f = await call('read_file', { folder: this.folder, path: this.path })
      this.text = f.text; this.modified = f.modified; this.eol = f.eol; this.bom = f.bom
      this.state = this.saved = undefined
      this.dirty = this.conflict = false
      this.error = ''
      this.loaded = ++this.version
    } catch (e) { this.error = String(e) }
  }
  /** Follows changes that Claude makes to the file. */
  async check() {
    if (this.error || !this.loaded) return
    const now = await call('file_modified', { folder: this.folder, path: this.path }).catch(() => '')
    if (!now || now === this.modified) return
    if (this.dirty) this.conflict = true
    else await this.load()
  }
  async save(overwrite = false) {
    const doc = this.state?.doc
    if (!doc || (!this.dirty && !overwrite)) return
    try {
      this.modified = await call('write_file', { folder: this.folder, path: this.path, text: doc.toString(), eol: this.eol === 'mixed' ? 'lf' : this.eol, bom: this.bom, expected: overwrite ? null : this.modified })
      if (this.eol === 'mixed') this.eol = 'lf'
      this.saved = doc
      this.dirty = !!this.state && !this.state.doc.eq(doc)
      this.conflict = false
    } catch (e) {
      if (String(e) === 'changed') this.conflict = true
      else store.notify('failed', `${this.path} wasn’t saved: ${e}`)
    }
  }
}
const open: Record<string, Buffer> = {}
export function buffer(folder: string, path: string): Buffer {
  const key = `${folder}\n${path}`
  let b = open[key]
  if (!b) { b = open[key] = new Buffer(folder, path); void b.load() }
  return b
}
export const unsaved = () => Object.values(open).filter((b) => b.dirty)

// Sample data for the browser version.
const disk: Record<string, string> = {
  'src/auth/refresh.ts': "import { store } from './store'\n\nlet pending: Promise<Token> | null = null\n\n/** Only one refresh runs at a time. */\nexport function refresh(): Promise<Token> {\n  pending ??= request().finally(() => {\n    pending = null\n  })\n  return pending\n}\n",
  'src/auth/store.ts': 'export const store = new Map<string, Token>()\n',
  'docs/setup.md': '# Setup\n\nInstall the dependencies, then start the server.\n\n1. `npm install`\n2. `npm run dev`\n\nThe settings are in `package.json`.\n',
  'docs/tray.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="200"><rect width="420" height="200" fill="#eef1f8"/><g fill="#1d2433"><rect x="60" y="50" width="52" height="56" rx="7"/><rect x="122" y="116" width="28" height="24" rx="7"/><rect x="60" y="116" width="52" height="24" rx="7"/></g><rect x="122" y="50" width="28" height="56" rx="7" fill="#2f6bff"/></svg>',
  'README.md': '# Web app\n\nRun `npm install`, then `npm run dev`.\n',
  'package.json': '{\n  "name": "web",\n  "scripts": { "dev": "vite", "test": "vitest" }\n}\n',
}
const stamps: Record<string, string> = {}
/** Claude Code's settings in the preview. */
const defaults: Record<string, Record<string, Json>> = { '': { model: 'opus', 'modelSettings.claude-opus-5-6.effortLevel': 'high' } }
const sample = {
  ...sampleClaude,
  read_picture: () => new TextEncoder().encode(disk['docs/tray.svg']).buffer,
  list_files: () => Object.keys(disk),
  find_files: ({ folder, names }: any) => names.map((n: string) => { const w = n.replaceAll('\\', '/').replace(/^\.\//, ''), all = Object.keys(disk); return (all.includes(w) ? [w] : all.filter((f) => f.endsWith('/' + w))).map((path) => ({ folder, path })) }),
  read_file: ({ path }: any) => { if (!(path in disk)) throw 'This file isn’t in the sample data.'; return { text: disk[path]!, modified: stamps[path] ?? '1', eol: 'lf', bom: false } },
  write_file: ({ path, text }: any) => { disk[path] = text; return (stamps[path] = String(Date.now())) },
  file_modified: ({ path }: any) => stamps[path] ?? '1',
  git_changes: () => ({ repo: true, branch: 'fix/token-refresh', untracked: ['src/auth/refresh.test.ts'], cut: false, diff: 'diff --git a/src/auth/refresh.ts b/src/auth/refresh.ts\n--- a/src/auth/refresh.ts\n+++ b/src/auth/refresh.ts\n@@ -3,6 +3,10 @@\n-export async function refresh() {\n-  return request()\n+let pending: Promise<Token> | null = null\n+\n+/** Only one refresh runs at a time. */\n+export function refresh(): Promise<Token> {\n+  pending ??= request().finally(() => {\n+    pending = null\n+  })\n+  return pending\n }\ndiff --git a/package.json b/package.json\n--- a/package.json\n+++ b/package.json\n@@ -1,4 +1,4 @@\n {\n   "name": "web",\n-  "scripts": { "dev": "vite" }\n+  "scripts": { "dev": "vite", "test": "vitest" }\n }' }),
  read_config: ({ folder }: any): ConfigFiles => structuredClone({ user: defaults['']!, shared: {}, folder: defaults[folder ?? 'none'] ?? {} }),
  write_config: ({ folder, key, value }: any) => {
    const at = (defaults[folder ?? ''] ??= {})
    if (value === null) delete at[key]
    else at[key] = value
    return null
  },
  run_command: ({ command }: any) => `$ ${command}\nSample output`,
  usage_history: ({ codex }: any) => Array.from({ length: 28 * 3 }, (_, n) => {
    const i = Math.floor(n / 3), d = new Date(Date.now() - i * 86_400_000), [session, folder] = ([['auth', '~/dev/atlas-api'], ['docs', '~/dev/handbook'], ['csv', '~/dev/ledger'], ['old', '~/dev/atlas-api']] as const)[(n + (i >> 1)) % 4]!
    const output = Math.round((d.getDay() % 6 ? 24_000 + ((n * 7919) % 11) * 8_000 : 5_000) * (i < 14 ? 1.3 : 1))
    return { day: d.toLocaleDateString('sv'), folder, session, codex: codex && n % 7 === 3, model: codex && n % 7 === 3 ? 'gpt-6-luna' : n % 4 ? 'claude-opus-5-6' : 'claude-haiku-5-5', replies: 14 + ((n * 37) % 30), output, input: output * 3, cached: output * 60 }
  }),
  search_sessions: ({ query }: any) => store.sessions.flatMap((s) => {
    const said = s.turns.flatMap((t) => t.blocks.flatMap((b) => (b.t === 'p' && b.text.toLowerCase().includes(query.toLowerCase()) ? [b.text] : []))).at(-1)
    return said ? [{ id: s.id, text: said.slice(0, 170) }] : []
  }),
}
