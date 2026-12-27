import { opener } from './opener'

export type Found = { folder: string; path: string; /** Which of several, on the phone. */ pick?: number }
/** Which names in a conversation are files. Asked in groups, because an answer can hold many. */
class Links {
  private found = $state<Record<string, Found[]>>({})
  private asked = new Map<string, number>()
  private next = new Map<string, { names: Set<string>; seen: Set<string> }>()
  get(folder: string, name: string): Found[] { return this.found[`${folder}\n${name}`] ?? [] }
  /** `seen`: files that the session has worked on. They win over others with the same name. */
  want(folder: string, name: string, seen: string[]) {
    const key = `${folder}\n${name}`, now = Date.now()
    // A file that wasn't there may have been made since.
    if (this.found[key]?.length || now - (this.asked.get(key) ?? 0) < 10_000) return
    this.asked.set(key, now)
    if (!this.next.size) setTimeout(() => void this.ask(), 80)
    const q = this.next.get(folder) ?? { names: new Set<string>(), seen: new Set<string>() }
    q.names.add(name)
    for (const f of seen) q.seen.add(f)
    this.next.set(folder, q)
  }
  private async ask() {
    const all = [...this.next]
    this.next.clear()
    for (const [folder, q] of all) {
      const names = [...q.names]
      for (let i = 0; i < names.length; i += 200) {
        const some = names.slice(i, i + 200), got = await opener.find(folder, some, [...q.seen]).catch(() => [])
        some.forEach((n, j) => { if (got[j]?.length) this.found[`${folder}\n${n}`] = got[j]! })
      }
    }
  }
}
export const links = new Links()
