import { store } from './store.svelte'

/** Copies, and says so next to the pointer. */
export async function copy(text: string, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); store.say(what) } catch { store.say('Couldn’t copy') }
}
