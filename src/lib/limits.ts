/** Usage limits over time, and when they would run out. Times are in milliseconds. */
import type { Agent } from './types'

export type Limit = {
  key: string; agent: Agent; name: string
  used: number
  /** 0 when the maker didn't say. */
  reset: number; length: number
  /** When it was last read. */
  at: number
  /** Each time the number changed, the oldest first. */
  past: [at: number, used: number][]
  /** Set when it was reset ahead of time. */
  since?: number
  /** The highest mark that was announced. */
  told: number
}
export type Reading = Pick<Limit, 'key' | 'agent' | 'name' | 'used' | 'reset' | 'length'>

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
export const marks = [95, 80] as const
export const over = (l: Limit, now: number) => !!l.reset && now >= l.reset

/**
 * The limit after a new reading, and the mark that it passed, if any.
 * `sure` is false when the reading may be an old one. Every session of Claude Code repeats the numbers of its own last reply.
 */
export function take(was: Limit | undefined, r: Reading, now: number, sure = true): { limit: Limit | undefined; mark?: number } {
  if (r.reset && r.reset <= now) return { limit: was }
  const held = was && !over(was, now) ? was : undefined
  const other = !!held && !!held.reset && !!r.reset && Math.abs(r.reset - held.reset) > 10 * MIN
  if (held && !sure && (other ? r.reset < held.reset : r.used < held.used)) return { limit: held }
  // Replies that end at the same time can arrive in the wrong order.
  if (held && !other && r.used < held.used && r.used >= held.used - 5) return { limit: { ...held, at: now } }
  const early = !!held && !other && r.used < held.used
  const base = held && !other && !early ? held : undefined
  const past = base ? [...base.past] : []
  if (past.at(-1)?.[1] !== r.used) past.push([now, r.used])
  const limit: Limit = { ...r, at: now, past: past.slice(-400), told: base?.told ?? 0, since: early ? now : base?.since }
  const mark = marks.find((m) => r.used >= m)
  if (!mark || mark <= limit.told) return { limit }
  limit.told = mark
  return { limit, mark }
}

/** Without the limits that are over and that a new answer no longer names, such as after a change of plan. */
export const current = (all: Limit[], agent: Agent, named: string[], now: number) => all.filter((l) => l.agent !== agent || named.includes(l.key) || !over(l, now))

/** The pace of the last hour, or of the last day for a limit of several days. Without a reading that old, the pace since the limit began. */
function pace(l: Limit, now: number): number | undefined {
  const span = l.length > DAY ? DAY : HOUR, from = now - span
  const began: [number, number] = l.since ? [l.since, l.past[0]?.[1] ?? l.used] : [l.reset - l.length, 0]
  const old = l.past.findLast((p) => p[0] <= from)
  const [at, used] = began[0] < from && old ? [from, old[1]] : began
  // The first minutes say little.
  if (now - at < span / 4) return undefined
  return Math.max(0, l.used - used) / (now - at)
}

/** When it is used up, if that comes before it resets. Otherwise how much is used by then. */
export function forecast(l: Limit, now: number): { full: number } | { left: number } | undefined {
  if (!l.reset || !l.length || over(l, now) || l.used >= 100) return undefined
  const p = pace(l, now)
  if (p === undefined) return undefined
  const full = now + (100 - l.used) / p
  return full < l.reset ? { full } : { left: Math.min(99, Math.round(l.used + p * (l.reset - now))) }
}

export function clock(t: number, now: number) {
  const d = new Date(t), time = d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  if (d.toDateString() === new Date(now).toDateString()) return time
  return `${d.toLocaleDateString('en', Math.abs(t - now) < 6 * DAY ? { weekday: 'short' } : { month: 'short', day: 'numeric' })} ${time}`
}
export function long(ms: number) {
  const m = Math.max(1, Math.round(ms / MIN))
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 && m < 600 ? ` ${m % 60} min` : ''}`
  const h = Math.round(m / 60)
  return `${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ''}`
}
/** What the forecast says, in a sentence. */
export function told(l: Limit, now: number) {
  const f = forecast(l, now)
  if (!f) return ''
  if ('full' in f) return `At this pace it’s used up at ${clock(f.full, now)}, ${long(l.reset - f.full)} before it resets.`
  return f.left - l.used < 1 ? 'It’s hardly rising now.' : `At this pace ${f.left}% is used when it resets.`
}

/** For where there is little room. */
export const shortName = (minutes?: number | null) => (!minutes ? 'limit' : minutes < 1440 ? `${Math.round(minutes / 60)}h` : minutes >= 10_000 && minutes < 11_000 ? 'week' : `${Math.round(minutes / 1440)}d`)
export const limitName = (minutes?: number | null) => (!minutes ? 'Limit' : minutes < 1440 ? `${Math.round(minutes / 60)}-hour limit` : minutes >= 10_000 && minutes < 11_000 ? 'Weekly limit' : `${Math.round(minutes / 1440)}-day limit`)
