/** The window's side of the phone: it answers what src-tauri/src/phone.rs passes on. */
import { activity, gist } from './activity'
import { goesUp, own } from './cloud.svelte'
import { apart } from './exchange'
import { opener } from './opener'
import { alertOf, mentions, pictureOf, replyOf, rowOf, sorted, talkOf, wantOf, type Overview, type Row } from './phone'
import { onPhone, prefs } from './settings.svelte'
import { store } from './store.svelte'
import type { Notice, Session } from './types'

type Device = { id: string; name: string; added: number; used: number; act: boolean; push: boolean }
type Ask = { id: string; what: string; [k: string]: unknown }
export type Hands = { load(s: Session): Promise<void>; earlier(id: string): Promise<void>; invoke<T>(name: string, args?: Record<string, unknown>): Promise<T>; channel(on: (v: Ask) => void): unknown }
export const phone = $state({ running: false, address: '', computer: 'This computer', /** Why it isn't running. */ error: '', /** The computer's whole name in the user's network. */ name: '', /** Where the page is over HTTPS, and why it isn't. */ secure: '', secureError: '', getting: false, devices: [] as Device[], url: '', until: 0 })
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
  const rows: Row[] = store.sessions.filter((s) => s.id !== prefs.manager && shown(s, where) && (s.turns.length || !s.fresh || where.has(s.id))).map((s) => {
    const doing = activity(s, 1).log.at(-1)
    return rowOf(s, where.get(s.id) ?? [], store.busy(s), { last: gist(s), now: doing ? `${doing.name} ${doing.arg}` : '' })
  })
  return { computer: phone.computer, palette: prefs.palette, tabs, at: store.tab, rows: sorted(rows), manager: store.get(prefs.manager) ? prefs.manager : '' }
}

/** Messages that arrived. A phone that lost its connection sends the same one again. */
const taken = new Map<string, Promise<unknown>>()
function reachable(s: Session) {
  if (s.ask || s.blocked || s.status === 'waiting') throw 'It waits for an answer first.'
  if (s.run === 'elsewhere') throw 'Another program has this session open.'
  if (store.raw[s.id]) throw 'Its terminal is open on the computer.'
}
/** `pictures`: their files. The server has kept them, and passes on no others. */
async function send(s: Session, text: string, pictures: string[]) {
  if (!(text.trim() || pictures.length) || text.length > 30_000) throw 'This message is empty or too long.'
  reachable(s)
  // Most of the others open something on the computer's screen.
  const command = /^\/[\w:.-]+(?=\s|$)/.exec(text)?.[0]
  if (command && command !== '/compact' && !(await store.addedIn(s.folder, s.agent)).some((c) => c.name === command)) throw `${command} works only on the computer. From here, skills, your own commands and /compact do.`
  if (pictures.length && (own(s) || goesUp(s))) throw 'Pictures can’t go to the cloud.'
  store.send(s.id, [text, ...pictures].filter(Boolean).join('\n'), [])
  return {}
}
/** Gives the words to the phone, not to the message box here. */
async function takeBack(s: Session) {
  reachable(s)
  const text = await store.unqueue(s.id)
  if (text === undefined) throw 'That isn’t possible right now. Try again.'
  if (!text) throw `${s.agent ? 'Codex' : 'Claude'} already has that message.`
  return apart(text)
}
/** A second Escape would open Claude Code's list of messages to go back to, so it gets only one. */
const stopped = new Map<string, number>()
function halt(s: Session, by: string) {
  if (s.status !== 'running' || Date.now() - (stopped.get(s.id) ?? 0) < 3000) return {}
  reachable(s)
  if (own(s)) throw 'This session runs in the cloud. It can be stopped on claude.ai.'
  stopped.set(s.id, Date.now())
  store.stop(s.id)
  store.notify('note', `“${by}” stopped “${s.title}”`, s.id)
  return {}
}
/** Does what a phone asked once, however often its request arrives. */
function once(key: string, act: () => Promise<unknown>) {
  const was = taken.get(key)
  if (was) return was
  const now = act()
  taken.set(key, now)
  now.catch(() => taken.delete(key))
  if (taken.size > 100) taken.delete(taken.keys().next().value!)
  return now
}
function reply(s: Session, q: Ask) {
  const r = replyOf(s, q)
  // The window ignores an answer that comes too soon to have been read.
  if (Date.now() - (s.askedAt ?? 0) < 400) throw 'This has just changed. Look at it again.'
  const what = 'allow' in r ? (r.allow ? 'allowed' : 'denied') : 'mode' in r ? 'approved the plan of' : 'answered', about = wantOf(s)!.text.split('\n')[0]!
  if ('allow' in r) store.answer(s.id, r.block, r.allow ? 'once' : 'denied')
  else store.respond(s.id, r)
  store.notify('note', `“${q.by}” ${what} ${'mode' in r ? `“${s.title}”` : about}`, s.id)
  return {}
}

/** What a phone may ask. The server passes on what changes something only for phones that may. */
export async function answer(q: Ask): Promise<unknown> {
  switch (q.what) {
    case 'session': {
      const s = known(q.session), count = Math.min(400, Math.max(1, Number(q.count) || 12))
      open = s.id
      await hands?.load(s)
      if (q.earlier && s.more) await hands?.earlier(s.id)
      return talkOf(s, store.busy(s), count, typeof q.since === 'string' ? q.since : undefined)
    }
    case 'want': return { want: wantOf(known(q.session), true) }
    case 'answer': return reply(known(q.session), q)
    case 'send': { const s = known(q.session); return once(String(q.key), () => send(s, String(q.text ?? ''), Array.isArray(q.pictures) ? q.pictures.map(String) : [])) }
    case 'back': { const s = known(q.session); return once(String(q.key), () => takeBack(s)) }
    case 'stop': return halt(known(q.session), String(q.by))
    case 'hurry': {
      const s = known(q.session)
      reachable(s)
      if (!s.waiting) throw `${s.agent ? 'Codex' : 'Claude'} already has that message.`
      store.sendNow(s.id)
      return {}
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
  if (q.what === 'paired') { phone.url = ''; void devices(); return store.notify('note', `“${q.name}” can now see Muntin. It only reads until you allow more in Settings > Phone.`) }
  if (q.what === 'devices') return void devices()
  const a = await answer(q).catch((e) => ({ error: String(e) }))
  await hands!.invoke('phone_reply', { id: q.id, answer: a })
}
export async function devices() { phone.devices = (await hands?.invoke<Device[]>('phone_devices')) ?? [] }
let starting = false
/** When the certificate was last asked for. */
let asked = 0
async function secure() {
  if (!prefs.phoneAlerts) {
    if (phone.secure) { await hands!.invoke('phone_secure', { on: false }); phone.url = '' }
    asked = 0
    return void Object.assign(phone, { secure: '', secureError: '' })
  }
  // Twice a day is enough to renew it in time. Whoever issues it doesn't want to be asked often after a failure.
  if (phone.secure ? Date.now() - asked < 12 * 3_600_000 : phone.secureError && phone.secureError !== 'nohttps' && Date.now() - asked < 600_000) return
  asked = Date.now(); phone.getting = !phone.secure
  try {
    const was = phone.secure
    phone.secure = await hands!.invoke<string>('phone_secure', { on: true }); phone.secureError = ''
    if (phone.secure !== was) phone.url = ''
  } catch (e) { phone.secureError = String(e); if (phone.secureError === 'nohttps') phone.secure = '' }
  phone.getting = false
}
/** Requests that the phones were told of. */
const told = new Set<string>()
/** Whoever sits at the computer answers there, so the phone hears of it only after a while. */
function alert(n: Notice) {
  const { session, request } = n, kind = n.kind
  if (!session || (kind !== 'needs' && kind !== 'reply') || !phone.secure || !phone.devices.some((d) => d.push)) return
  const look = (again: boolean) => {
    const s = store.get(session), a = s && (s.id === prefs.manager || shown(s, inTabs())) && !(kind === 'reply' && n.read) && alertOf(s, kind, request)
    if (!a || (request && told.has(request))) return
    if (again && store.watching(session)) return void setTimeout(look, 45_000, false)
    if (request) told.add(request)
    void hands!.invoke('phone_notify', { session, title: a.title, body: a.body, needs: a.needs }).catch(console.error)
  }
  setTimeout(look, 15_000, true)
}
/** Turns it on or off, as the setting says. Also after Tailscale was off for a while. */
async function settle() {
  if (!hands || starting) return
  starting = true
  try {
    if (!prefs.phone) { if (phone.running) await hands.invoke('phone_stop'); Object.assign(phone, { running: false, error: '', url: '', address: '', secure: '', secureError: '' }); sent = ''; return }
    const i = await hands.invoke<{ address: string; computer: string; name: string }>('phone_start', { onAsk: hands.channel((q) => void heard(q).catch(console.error)) })
    Object.assign(phone, { running: true, error: '', ...i })
    await devices()
    await secure()
  } catch (e) { Object.assign(phone, { running: false, error: String(e), secure: '' }) } finally { starting = false }
}
export async function newCode() { phone.url = (await hands?.invoke<string>('phone_code')) ?? ''; phone.until = Date.now() + 300_000 }
export async function letAct(id: string, on: boolean) { await hands?.invoke('phone_act', { id, on }); await devices() }
export async function removeDevice(id: string) { await hands?.invoke('phone_remove', { id }); await devices() }
export function connectPhone(h: Hands) {
  hands = h
  onPhone.run = () => { asked = 0; void settle() }
  store.onNotice = alert
  void settle()
  setInterval(() => void news().catch(console.error), 700)
  setInterval(() => { if (prefs.phone) void settle() }, 30_000)
}
