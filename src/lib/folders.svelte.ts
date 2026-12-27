/** Folders that were renamed or moved. Claude Code goes on with a conversation from the new place, so only the place has to be known. */
import { invoke } from '@tauri-apps/api/core'
import { moved } from './manager'
import { prefs, savePrefs } from './settings.svelte'
import { store } from './store.svelte'
import type { Cell, Session } from './types'

const live = '__TAURI_INTERNALS__' in globalThis
export type Moved = { folder: string; found: number }
/** Where a session's folder may be now, the likeliest first. */
export const findMoved = (s: Session): Promise<Moved[]> => {
  const files = [...new Set(store.sessions.filter((x) => x.folder === s.folder).flatMap((x) => x.files))]
  return live ? invoke<Moved[]>('find_moved', { folder: s.folder, files }) : Promise.resolve([{ folder: `${s.folder}-renamed`, found: files.length }])
}
export const isFolder = (path: string): Promise<boolean> => (live ? invoke<boolean>('is_folder', { path }) : Promise.resolve(true))

const at = <T extends Cell | null>(c: T): T => (c && 'folder' in c && c.folder ? { ...c, folder: moved(c.folder, prefs.moved) } : c)
/** Says where a folder is now. Everything that was in it follows: sessions, open files, to-dos and saved layouts. */
export async function moveFolder(from: string, to: string): Promise<number> {
  const clean = (p: string) => p.trim().replace(/[\\/]+$/, '')
  from = clean(from); to = clean(to)
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) throw 'Choose another folder.'
  if (await isFolder(from) && live) throw `${from} still exists, so its sessions stay there.`
  if (!(await isFolder(to))) throw `There is no folder ${to}.`
  // Moved back: the older note would send it round in a circle.
  prefs.moved = { ...Object.fromEntries(Object.entries(prefs.moved).filter(([k]) => k.toLowerCase() !== to.toLowerCase())), [from]: to }
  let n = 0
  for (const s of store.sessions) { const now = moved(s.folder, prefs.moved); if (now !== s.folder) { s.folder = now; s.gone = false; n++ } }
  store.cells = store.cells.map(at)
  store.tabs = store.tabs.map((t) => ({ ...t, cells: t.cells.map(at) }))
  for (const r of prefs.news) if (r.on === 'folder') r.key = moved(r.key, prefs.moved)
  for (const t of prefs.todos) t.folder = moved(t.folder, prefs.moved)
  prefs.workspaces = $state.snapshot(prefs.workspaces).map((w) => ({ ...w, cells: w.cells.map(at) }))
  savePrefs()
  if (live) await invoke('move_memory', { from, to }).catch(console.error)
  return n
}
