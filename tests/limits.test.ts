import assert from 'node:assert/strict'
import { test } from 'node:test'
import { current, forecast, limitName, long, shortName, take, told, type Limit, type Reading } from '../src/lib/limits.ts'

const min = 60_000, hour = 60 * min, day = 24 * hour, now = new Date(2026, 11, 22, 12).getTime()
const read = (used: number, reset = now + 2 * hour, length = 5 * hour): Reading => ({ key: 'k', agent: 'claude', name: '5-hour limit', used, reset, length })
/** Readings of [minutes before now, percent]. */
const after = (list: [number, number][], reset?: number, length?: number) => list.reduce<Limit | undefined>((l, [ago, used]) => take(l, read(used, reset, length), now - ago * min).limit, undefined)!

test('each mark is announced once for each window', () => {
  let l: Limit | undefined
  const go = (used: number, at = now, reset?: number) => { const r = take(l, read(used, reset), at); l = r.limit; return r.mark }
  assert.deepEqual([go(70), go(81), go(85), go(80), go(82), go(96), go(97)], [undefined, 80, undefined, undefined, undefined, 95, undefined])
  // The next window.
  assert.equal(go(3, now + 3 * hour, now + 7 * hour), undefined)
  assert.equal(go(96, now + 4 * hour, now + 7 * hour), 95)
})
test('an old number from another session changes nothing', () => {
  const l = after([[30, 40], [5, 62]])
  assert.equal(take(l, read(40), now, false).limit!.used, 62)
  assert.equal(take(l, read(90, now + hour), now, false).limit!.used, 62)
  assert.equal(take(l, read(61), now).limit!.used, 62) // Two replies in the wrong order.
  assert.equal(take(l, read(64), now, false).limit!.used, 64)
  assert.equal(take(l, read(99, now - 1), now).limit!.used, 62) // Its window is over.
})
test('a limit that was reset early starts over', () => {
  const l = take(after([[60, 90], [5, 96]]), read(1), now).limit!
  assert.deepEqual([l.used, l.told, l.since, l.past], [1, 0, now, [[now, 1]]])
  assert.equal(forecast(l, now), undefined)
  assert.deepEqual(forecast({ ...l, used: 11, past: [[now, 1], [now + 30 * min, 11]] }, now + 30 * min), { left: 41 })
  // Another account can reset sooner.
  assert.equal(take(l, read(50, now + hour), now).limit!.used, 50)
})
test('the forecast follows the last hour', () => {
  assert.deepEqual(forecast(after([[120, 20], [60, 40], [0, 70]]), now), { full: now + hour })
  assert.equal(told(after([[120, 20], [60, 40], [0, 70]]), now), 'At this pace it’s used up at 13:00, 1 h before it resets.')
  // Nothing was used in the last hour.
  assert.deepEqual(forecast(after([[150, 30], [70, 50]]), now), { left: 50 })
  assert.match(told(after([[150, 30], [70, 50]]), now), /hardly/)
})
test('a first reading goes by the time since the limit began', () => {
  assert.deepEqual(forecast(after([[0, 30]]), now), { left: 50 })
  assert.equal(forecast(after([[0, 5]], now + 4.9 * hour), now), undefined)
  assert.deepEqual(forecast(after([[0, 60]], now + 3.5 * day, 7 * day), now), { full: now + 40 / 60 * 3.5 * day })
})
test('a weekly limit follows the last day', () => {
  assert.deepEqual(forecast(after([[2 * 1440, 10], [1440, 30], [0, 40]], now + 3 * day, 7 * day), now), { left: 70 })
})
test('without a reset time, or once it is over, there is no forecast', () => {
  assert.equal(forecast(after([[0, 30]], 0), now), undefined)
  assert.equal(forecast(after([[0, 30]]), now + 3 * hour), undefined)
  assert.equal(forecast(after([[0, 100]]), now), undefined)
})
test('names and lengths', () => {
  assert.deepEqual([300, 10_080, 43_200, null].map(limitName), ['5-hour limit', 'Weekly limit', '30-day limit', 'Limit'])
  assert.deepEqual([300, 10_080, 43_200, null].map(shortName), ['5h', 'week', '30d', 'limit'])
  assert.deepEqual([20 * min, 65 * min, 13.4 * hour, 50 * hour].map(long), ['20 min', '1 h 5 min', '13 h', '2 d 2 h'])
})
test('a limit that the plan no longer has goes once its window is over', () => {
  const l = (key: string, agent: 'claude' | 'codex', reset: number): Limit => ({ ...read(10, reset), key, agent, at: now, past: [], told: 0 })
  const all = [l('5h', 'claude', now - 1), l('week', 'claude', now + day), l('old', 'codex', now - 1)]
  assert.deepEqual(current(all, 'claude', ['week'], now).map((x) => x.key), ['week', 'old'])
  // Still running, so it may only be missing from this answer.
  assert.deepEqual(current(all, 'claude', ['5h'], now).map((x) => x.key), ['5h', 'week', 'old'])
})
