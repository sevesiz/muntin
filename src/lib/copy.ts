import { opener } from './opener'

/** Copies, and says so next to the pointer. */
export async function copy(text: string, what = 'Copied') {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text)
    // A page without HTTPS, such as the one on the phone, has only this way.
    else {
      const t = document.createElement('textarea')
      t.value = text; t.style.cssText = 'position:fixed;opacity:0'
      document.body.append(t); t.select()
      const done = document.execCommand('copy')
      t.remove()
      if (!done) throw 0
    }
    opener.say(what)
  } catch { opener.say('Couldn’t copy') }
}
