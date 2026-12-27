import type { State } from '../lib/phone'
const KEY = 'muntin.phone'
/** How the overview is shown. Panes or a list is remembered on this phone. */
class View {
  /** The tab chosen here, '' for all sessions. Until one is chosen, it goes with the computer. */
  tab = $state<string | null>(null); only = $state<State | ''>(''); list = $state(false)
  constructor() { try { this.list = !!JSON.parse(localStorage.getItem(KEY) ?? '{}').list } catch { /* The first time. */ } }
  set(v: { list: boolean }) { this.list = v.list; localStorage.setItem(KEY, JSON.stringify(v)) }
}
export const view = new View()
