/** What only the installed program does: its settings file, updates, and starting at sign-in. */
import { invoke } from '@tauri-apps/api/core'
import { fromFile, toFile } from './portable'
import { onSave, prefs, savePrefs } from './settings.svelte'
import { store } from './store.svelte'
import { mac } from './system'
import { fonts, themes } from './themes'

let written = '', timer: ReturnType<typeof setTimeout> | undefined, told = false, broken = false
async function write() {
  const text = toFile($state.snapshot(prefs))
  if (broken || text === written) return
  try { await invoke('write_settings', { text }); written = text }
  catch (e) { if (!told) store.notify('note', `Your settings couldn’t be saved in ${store.home}, so they are kept only inside Muntin. ${e}`); told = true }
}
/** The file wins over what Muntin remembers, so settings can be moved or restored by copying it. */
export async function connectSettings() {
  store.home = await invoke<string>('home_folder').catch(() => '')
  try {
    const text = await invoke<string | null>('read_settings')
    if (text !== null) { Object.assign(prefs, fromFile(text, $state.snapshot(prefs), { palette: Object.keys(themes), font: Object.keys(fonts), hoverZone: ['pane', 'middle', 'bar'], managerReports: ['all', 'given', 'off'] })); written = text; savePrefs() }
  } catch (e) {
    // Left as it is, so that whoever edited it can repair it.
    broken = true
    store.notify('note', `${store.home}${mac ? '/' : '\\'}settings.json couldn’t be read, so Muntin uses the settings from last time and leaves the file alone. ${e}`)
  }
  onSave.run = () => { clearTimeout(timer); timer = setTimeout(write, 400) }
  await write()
}
export const saveNow = () => { clearTimeout(timer); return write() }

/** Which sessions were awake when an update closed Muntin. The next start goes straight back to them. */
const BACK = 'muntin.updated'
export function backFromUpdate(): string[] | null {
  const saved = localStorage.getItem(BACK)
  localStorage.removeItem(BACK)
  try { const ids: unknown = JSON.parse(saved ?? 'null'); return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : null } catch { return null }
}

let typed = 0
/** `busy`: how many sessions would be cut off, `unsaved`: files whose changes would be lost, `awake`: what to start again. */
export function connectUpdates(busy: () => number, unsaved: () => { folder: string; path: string }[], awake: () => string[]) {
  const u = store.update
  addEventListener('keydown', () => (typed = Date.now()), true)
  void invoke<{ version: string; installed: boolean }>('this_copy').then((c) => Object.assign(u, c))
  u.check = async () => {
    if (u.checking) return
    u.checking = true
    u.error = ''
    try { u.ready = (await invoke<string | null>('update_check')) ?? ''; u.checked = Date.now() } catch (e) { u.error = String(e) }
    u.checking = false
  }
  u.install = async () => {
    u.waiting = false
    u.error = ''
    u.files = unsaved()
    if (u.files.length) return
    await saveNow()
    localStorage.setItem(BACK, JSON.stringify(awake()))
    try { await invoke('update_install') } catch (e) { localStorage.removeItem(BACK); u.error = String(e); store.notify('failed', `The update couldn’t be installed. ${e}`) }
  }
  const look = () => { if (prefs.update) void u.check() }
  setTimeout(look, 8000)
  // Every four hours, and a bit less, so that a timer that is early doesn't add an hour. After a failure, in an hour.
  setInterval(() => { if (Date.now() - u.checked > 3.9 * 3_600_000) look() }, 3_600_000)
  setInterval(() => { u.busy = busy(); if (u.files.length) u.files = unsaved(); if (u.waiting && !u.busy && !unsaved().length && Date.now() - typed > 15_000) void u.install() }, 1000)
}
export const autostart = { get: () => invoke<boolean>('starts_at_login'), set: (on: boolean) => invoke('start_at_login', { on }) }
