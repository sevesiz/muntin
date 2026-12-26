/** Stands in for Claude Code's menus in the browser preview. */
import type { Screen } from './menus'
import type { Store } from './store.svelte'
import type { Driver } from './types'

type Menus = Pick<Driver, 'openMenu' | 'look' | 'boxed' | 'drive' | 'press' | 'choose' | 'menuBack' | 'closeMenu' | 'showMenu' | 'rewindTo' | 'rewind'>
const servers = { kind: 'servers', total: 4, servers: [
  { name: 'github', mark: '✔', info: '26 tools', group: '' }, { name: 'postgres', mark: '✘', info: '', group: '' },
  { name: 'linear', mark: '!', info: '', group: '' }, { name: 'muntin', mark: '✔', info: '6 tools', group: '' } ] } satisfies Screen
export function sampleMenus(store: Store): Menus {
  let now: Screen | null = null
  return {
    async openMenu(id, command) {
      if (command === '/remote-control') { now = null; store.get(id)!.remote ??= 'https://claude.ai/code/session_sample'; return servers }
      return (now = command === '/export' ? { kind: 'options', title: 'Export conversation', fields: [], notes: [], at: 0, art: [], options: ['Copy to clipboard  Copy the conversation to your system clipboard', 'Save to file  Save the conversation to a file in the current directory'] } : servers)
    },
    boxed: () => !now,
    drive: async () => {},
    look: () => now && { screen: now, keys: [], odd: false },
    press: async () => {},
    choose: async (_, line) => (now = line.startsWith('Copy to') || line.startsWith('Save to') ? null : servers.servers.some((x) => x.name === line) ? { kind: 'options', title: line, art: [], fields: [['Status', line === 'postgres' ? '✘ failed' : '✔ connected'], ['Config location', '~/dev/atlas-api/.mcp.json']], notes: [], options: ['View tools', 'Reconnect', 'Disable in this project', 'Back'], at: 0 } : null),
    menuBack: async () => (now = servers),
    closeMenu: async () => { now = null },
    showMenu() {},
    rewindTo: async () => ({ kind: 'options', title: 'Rewind', art: [], fields: [], at: 0, notes: ['The conversation goes back to before this message.', 'The code will be restored +1 -4 in refresh.ts.', '⚠ Restored files go back whole, losing later changes by anyone. Bash changes to other files are not undone.'], options: ['Restore code and conversation', 'Restore conversation', 'Restore code', 'Summarize from here', 'Summarize up to here', 'Never mind'] }),
    async rewind(id, turn, option) {
      const s = store.get(id)!, i = s.turns.findIndex((t) => t.id === turn)
      if (!/^Restore.*conversation/.test(option)) return
      store.drafts[id] = s.turns[i]!.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n')
      Object.assign(s, { turns: s.turns.slice(0, i), status: 'idle' })
    },
  }
}
