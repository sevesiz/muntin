/** The window's side of the phone: it answers what src-tauri/src/phone.rs passes on. */
import { activity, gist } from './activity'
import { opener } from './opener'
import { mentions, pictureOf, rowOf, sorted, talkOf, type Overview, type Row } from './phone'
import { onPhone, prefs } from './settings.svelte'
import { store } from './store.svelte'
import type { Session } from './types'

type Device = { id: string; name: string; added: number; used: number }
type Ask = { id: string; what: string; [k: string]: unknown }
export type Hands = { load(s: Session): Promise<void>; earlier(id: string): Promise<void>; invoke<T>(name: string, args?: Record<string, unknown>): Promise<T>; channel(on: (v: Ask) => void): unknown }
export const phone = $state({ running: false, address: '', computer: 'This computer', /** Why it isn't running. */ error: '', devices: [] as Device[], url: '', until: 0 })
let hands: Hands | undefined
/** When a phone last asked for news, and the session that is open on it. */
let here = 0, open = ''

/** The sessions that a phone may see: those in a tab, awake or at work. */
const inTabs = () => new Set(store.phoneTabs().flatMap((t) => t.ids))
const shown = (s: Session, tabs: { has(id: string): boolean }) => !s.parent && (tabs.has(s.id) || s.awake || s.status !== 'idle')
const known = (id: unknown) => { const s = store.sessions.find((x) => x.id === id && (x.id === prefs.manager || shown(x, inTabs()))); if (!s) throw 'This session isn’t open on the computer.'; return s }
const held = (s: Session) => [...s.files, ...(s.places ?? [])]

export function overview(): Overview {
  const tabs = store.phoneTabs(), where = new Map<string, string[]>()
  for (const t of tabs) for (const id of t.ids) where.set(id, [...(where.get(id) ?? []), t.id])
  const rows: Row[] = store.sessions.filter((s) => s.id !== prefs.manager && shown(s, where) && (s.turns.length || !s.fresh)).map((s) => {
    const doing = activity(s, 1).log.at(-1)
    return rowOf(s, where.get(s.id) ?? [], store.busy(s), { last: gist(s), now: doing ? `${doing.name} ${doing.arg}` : '' })
  })
  return { computer: phone.computer, palette: prefs.palette, tabs: tabs.filter((t) => t.ids.length).map(({ id, name }) => ({ id, name })), rows: sorted(rows), manager: store.get(prefs.manager) ? prefs.manager : '' }
}

/** What a phone may ask. Nothing here changes anything. */
export async function answer(q: Ask): Promise<unknown> {
  switch (q.what) {
    case 'session': {
      const s = known(q.session), count = Math.min(400, Math.max(1, Number(q.count) || 12))
      open = s.id
      await hands?.load(s)
      if (q.earlier && s.more) await hands?.earlier(s.id)
      return talkOf(s, store.busy(s), count, typeof q.since === 'string' ? q.since : undefined)
    }
    case 'picture': return { src: pictureOf(known(q.session), String(q.turn), String(q.ref)) ?? '' }
    case 'find': {
      const s = known(q.session), names = Array.isArray(q.names) ? q.names.slice(0, 200).map(String) : []
      const ok = names.filter((n) => mentions(s, n)), got = await opener.find(s.folder, ok, held(s))
      return names.map((n) => (got[ok.indexOf(n)] ?? []).filter((f) => f.path).map((f) => ({ folder: f.folder === s.folder ? '' : f.folder, path: f.path })))
    }
    case 'place': {
      const s = known(q.session), name = String(q.name)
      if (!mentions(s, name)) return null
      return (await opener.find(s.folder, [name], held(s)))[0]?.filter((f) => f.path)[Number(q.pick) || 0] ?? null
    }
  }
  throw `Unknown question: ${q.what}`
}

let sending = false, sent = ''
async function news() {
  if (!hands || sending || Date.now() - here > 40_000) return
  sending = true
  try {
    const s = store.get(open), tabs = inTabs()
    // Sessions in other tabs may not have been read yet.
    await Promise.all([...store.sessions.filter((x) => tabs.has(x.id) && !x.loaded && !x.fresh).slice(0, 6), ...(s ? [s] : [])].map((x) => hands!.load(x).catch(() => {})))
    const now = JSON.stringify(overview())
    if (now !== sent) { await hands.invoke('phone_push', { state: now }); sent = now }
  } finally { sending = false }
}

async function heard(q: Ask) {
  if (q.what === 'here') { here = Date.now(); if (typeof q.open === 'string') open = q.open; return news() }
  if (q.what === 'paired') { phone.url = ''; void devices(); return store.notify('note', `“${q.name}” can now see Muntin.`) }
  const a = await answer(q).catch((e) => ({ error: String(e) }))
  await hands!.invoke('phone_reply', { id: q.id, answer: a })
}
export async function devices() { phone.devices = (await hands?.invoke<Device[]>('phone_devices')) ?? [] }
let starting = false
/** Turns it on or off, as the setting says. Also after Tailscale was off for a while. */
async function settle() {
  if (!hands || starting) return
  starting = true
  try {
    if (!prefs.phone) { if (phone.running) await hands.invoke('phone_stop'); Object.assign(phone, { running: false, error: '', url: '', address: '' }); sent = ''; return }
    const i = await hands.invoke<{ address: string; computer: string }>('phone_start', { onAsk: hands.channel((q) => void heard(q).catch(console.error)) })
    Object.assign(phone, { running: true, error: '', ...i })
    await devices()
  } catch (e) { Object.assign(phone, { running: false, error: String(e) }) } finally { starting = false }
}
export async function newCode() { phone.url = (await hands?.invoke<string>('phone_code')) ?? ''; phone.until = Date.now() + 300_000 }
export async function removeDevice(id: string) { await hands?.invoke('phone_remove', { id }); await devices() }
export function connectPhone(h: Hands) {
  hands = h
  onPhone.run = () => void settle()
  void settle()
  setInterval(() => void news().catch(console.error), 700)
  setInterval(() => { if (prefs.phone) void settle() }, 30_000)
}
