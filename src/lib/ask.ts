import { need, type Answers } from './claude'
import { call } from './files.svelte'
import { prefs } from './settings.svelte'
import { store } from './store.svelte'

/** Asks Claude Code about a session's folder. The session itself isn't touched. */
export function asking(id: string, asks: string[], more: { servers?: boolean; turn?: [string, boolean] } = {}): Promise<Answers> {
  const s = store.get(id)
  if (!s) return Promise.reject('This session has ended.')
  return call('ask_claude', { ask: { folder: s.folder, asks, model: prefs.options[id]?.model || null, servers: !!more.servers, turn: more.turn ?? null } })
}
export const ask = async (id: string, asks: string[]) => (await asking(id, asks)).answers.map(need)

/** Has a running session do something with one command. False when it can't take one now. */
export function tell(id: string, command: string): boolean {
  const s = store.get(id)
  if (!store.driver || !s?.awake || s.status !== 'idle' || s.ask || s.blocked || s.run !== 'ready') return false
  store.driver.command(id, command)
  return true
}
