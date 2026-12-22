/** Stands in for Claude Code's menus in the browser preview. */
import type { Screen } from './menus'
import type { Store } from './store.svelte'
import type { Driver } from './types'

type Menus = Pick<Driver, 'openMenu' | 'look' | 'choose' | 'menuBack' | 'closeMenu' | 'showMenu' | 'rewindTo' | 'rewind'>
const servers = { kind: 'servers', total: 4, servers: [
  { name: 'github', mark: '✔', info: '26 tools', group: '' }, { name: 'postgres', mark: '✘', info: '', group: '' },
  { name: 'linear', mark: '!', info: '', group: '' }, { name: 'muntin', mark: '✔', info: '6 tools', group: '' } ] } satisfies Screen
export function sampleMenus(store: Store): Menus {
  let now: Screen | null = null
  return {
    openMenu: async () => (now = servers),
    look: () => now,
    choose: async (_, line) => (now = servers.servers.some((x) => x.name === line) ? { kind: 'options', title: line, fields: [['Status', line === 'postgres' ? '✘ failed' : '✔ connected'], ['Config location', '~/dev/atlas-api/.mcp.json']], notes: [], options: ['View tools', 'Reconnect', 'Disable in this project', 'Back'], at: 0 } : null),
    menuBack: async () => (now = servers),
    closeMenu: async () => { now = null },
    showMenu() {},
    rewindTo: async () => ({ kind: 'options', title: 'Rewind', fields: [], at: 0, notes: ['The conversation goes back to before this message.', 'The code will be restored +1 -4 in refresh.ts.', '⚠ Restored files go back whole, losing later changes by anyone. Bash changes to other files are not undone.'], options: ['Restore code and conversation', 'Restore conversation', 'Restore code', 'Summarize from here', 'Summarize up to here', 'Never mind'] }),
    async rewind(id, turn, option) {
      const s = store.get(id)!, i = s.turns.findIndex((t) => t.id === turn)
      if (!/^Restore.*conversation/.test(option)) return
      store.drafts[id] = s.turns[i]!.blocks.flatMap((b) => (b.t === 'p' ? [b.text] : [])).join('\n')
      Object.assign(s, { turns: s.turns.slice(0, i), status: 'idle' })
    },
  }
}
