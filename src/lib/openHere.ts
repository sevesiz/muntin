/** What files and links in a conversation do in the window. */
import { call } from './files.svelte'
import { opener } from './opener'
import { store } from './store.svelte'

const pictures = new Map<string, Promise<string>>()
Object.assign(opener, {
  link: (url) => { if (store.driver) store.driver.link(url); else open(url, '_blank', 'noopener') },
  find: (folder, names, seen) => call('find_files', { folder, names, seen }),
  open: (file, _, line) => store.openFound(file, line),
  picture({ folder, path }) {
    const key = `${folder}\n${path}`
    let p = pictures.get(key)
    if (!p) {
      // An SVG only draws. An image can't run what is in it.
      p = call('read_picture', { folder, path }).then((b) => URL.createObjectURL(new Blob([b], { type: /\.svg$/i.test(path) ? 'image/svg+xml' : '' })))
      p.catch(() => pictures.delete(key))
      pictures.set(key, p)
      if (pictures.size > 40) { const [old, was] = pictures.entries().next().value!; pictures.delete(old); void was.then(URL.revokeObjectURL, () => {}) }
    }
    return p
  },
  say: (text) => store.say(text),
} satisfies typeof opener)
