/** Keeps the limits over a restart, so that the forecast has something to go by and nothing is announced twice. */
import { clock, current, take, told, type Limit, type Reading } from './limits'
import type { Agent } from './types'
import { store } from './store.svelte'

const KEY = 'muntin.limits'
export const time = $state({ now: Date.now() })
setInterval(() => (time.now = Date.now()), 20_000)

const fine = (l: any): l is Limit => typeof l?.key === 'string' && typeof l.name === 'string' && [l.used, l.reset, l.length, l.at, l.told].every(Number.isFinite) && Array.isArray(l.past)
export function loadLimits() {
  try { const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(saved)) store.limits = saved.filter(fine) } catch { /* Start empty. */ }
}
// Another window of Muntin read something newer.
addEventListener('storage', (e) => { if (e.key === KEY && store.driver) loadLimits() })

/** Another account has limits of its own. */
export function forgetLimits(agent: Agent) {
  store.limits = store.limits.filter((l) => l.agent !== agent)
  localStorage.setItem(KEY, JSON.stringify(store.limits))
}

/** An answer named these limits. */
export function named(agent: Agent, keys: string[]) {
  const left = current(store.limits, agent, keys, Date.now())
  if (!keys.length || left.length === store.limits.length) return
  store.limits = left
  if (store.driver) localStorage.setItem(KEY, JSON.stringify(store.limits))
}

export function reading(r: Reading, sure = true) {
  const now = (time.now = Date.now()), i = store.limits.findIndex((l) => l.key === r.key)
  const { limit, mark } = take(i < 0 ? undefined : $state.snapshot(store.limits[i]) as Limit, r, now, sure)
  if (!limit) return
  if (i < 0) store.limits = [...store.limits, limit].sort((a, b) => a.agent.localeCompare(b.agent) || a.length - b.length)
  else store.limits[i] = limit
  if (store.driver) localStorage.setItem(KEY, JSON.stringify(store.limits))
  if (mark) store.notify('limit', [`${Math.round(limit.used)}% of ${limit.agent === 'codex' ? 'Codex’s' : 'the'} ${limit.name.replace(/^W/, 'w')} is used.`, told(limit, now) || (limit.reset && `It resets ${clock(limit.reset, now)}.`)].filter(Boolean).join(' '))
}
