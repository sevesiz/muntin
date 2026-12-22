type Said = { id: string; at?: number; text: string }
export type Await = { since: number; done: Set<string> }

const bare = (t: string) => t.replace(/[\uE000\uE001\s]/g, '')

/**
 * What is still on its way: `queued` without the messages that the transcript shows by now.
 * It goes by when a message was sent, not by how many there are, because the transcript can be read again from the start at any moment.
 */
export function arrived(queued: string[], said: Said[], w: Await): string[] {
  let left = queued
  for (const p of said) {
    if (!left.length) break
    if (!p.at || p.at < w.since || w.done.has(p.id)) continue
    w.done.add(p.id)
    // Messages sent close together can arrive as one.
    let rest = bare(p.text), n = 0
    while (n < left.length && rest && rest.startsWith(bare(left[n]!))) rest = rest.slice(bare(left[n++]!).length)
    left = left.slice(rest ? 1 : Math.max(1, n))
  }
  return left
}
