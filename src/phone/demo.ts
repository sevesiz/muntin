/** Answers from the sample data, for `npm run dev` at /phone.html?demo. Not part of a build. */
import { opener } from '../lib/opener'
import { call } from '../lib/files.svelte'
import { answer, overview } from '../lib/phone.svelte'
import { store } from '../lib/store.svelte'
import { fileUrl, link } from './link.svelte'

// The window's way to files answers here, and the page keeps its own.
const page = { ...opener }
await import('../lib/openHere')
const here = { ...opener }
Object.assign(opener, page)
let n = 1, was = ''
/** `?demo=read`: a phone that may not reply. */
const may = () => new URLSearchParams(location.search).get('demo') !== 'read'
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
const place = async (q: URLSearchParams) => { const o = opener.find; opener.find = here.find; try { return (await answer({ id: '', what: 'place', session: q.get('session'), name: q.get('name'), pick: q.get('pick') })) as { folder: string; path: string } | null } finally { opener.find = o } }
const real = window.fetch
window.fetch = async (input, init) => {
  const u = new URL(String(input), location.href), q = u.searchParams
  if (u.pathname === '/api/state') { for (let i = 0; i < 40; i++) { const now = JSON.stringify(overview()); if (now !== was || !q.has('after')) { was = now; return json({ n: ++n, act: may(), state: overview() }) } await new Promise((r) => setTimeout(r, 250)); if (init?.signal?.aborted) throw 0 } return new Response(null, { status: 204 }) }
  if (u.pathname === '/api/ask') {
    const v = JSON.parse(String(init?.body)), was = opener.find
    if ((v.what === 'send' || v.what === 'answer') && !may()) return new Response(null, { status: 403 })
    if (v.what === 'find') opener.find = here.find
    try { return json(await answer({ id: '', by: 'Phone', ...v }).catch((e) => ({ error: String(e) }))) } finally { opener.find = was }
  }
  if (u.pathname === '/api/file') { const p = await place(q); if (!p) return new Response(null, { status: 404 }); return new Response((await call('read_file', p)).text, { headers: { 'x-kind': /\.svg$/.test(p.path) ? 'image' : 'text' } }) }
  return real(input, init)
}
export { fileUrl, link, store }
Object.assign(window, { store })
