<!-- What one of Claude Code's commands shows: a choice, a text, or the link of Remote Control. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { copy } from '../copy'
  import { untrack } from 'svelte'
  import { fits, type Look } from '../menus'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  import { call } from '../files.svelte'
  import type { Doing } from '../panel'
  import Icon from './Icon.svelte'
  import Panel from './Panel.svelte'
  const { id, command = '', wait, mirror: whole, stay, said } = untrack(() => store.menu!), menus = store.menus
  const s = $derived(store.get(id))
  let look = $state.raw<Look | null>(menus.look(id)), busy = $state(false), error = $state(''), mirror = $state(!!whole)
  let open = untrack(() => !!look || mirror), gone = false, done = 0
  const waking = $derived(wait && s?.run !== 'ready')
  const screen = $derived(look?.screen), remote = $derived(!look && command === '/remote-control' ? s?.remote : undefined)
  /** Several tabs stand in the title, with wide gaps. */
  const title = $derived(remote ? 'Remote Control is on' : (screen && 'title' in screen ? screen.title : command).split(/\s{2,}/))
  const key = (k: string) => look?.keys.find(([x]) => x === k)?.[1]
  const sides = $derived(screen?.kind === 'panel' ? undefined : key('←/→')), enter = $derived(screen?.kind === 'text' ? key('enter') : undefined)
  const letters = $derived(screen?.kind === 'text' || screen?.kind === 'panel' ? (look?.keys.filter(([k]) => /^[a-z]$/.test(k)) ?? []) : [])
  /** A scale such as low, medium, high, with the sign over the choice in use. */
  const scale = $derived.by(() => {
    if (screen?.kind !== 'text') return null
    const at = screen.lines.findIndex((l) => /[▲▼]/.test(l)), under = screen.lines[at + 1] ?? '', words = [...under.matchAll(/(?<=^|\s{2})[A-Za-z]+(?=\s{2}|$)/g)].map((m) => ({ word: m[0], x: m.index + m[0].length / 2 }))
    if (at < 0 || words.length < 3) return null
    const x = screen.lines[at]!.search(/[▲▼]/), near = words.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
    return { words: words.map((w) => w.word), now: words.indexOf(near), rest: screen.lines.filter((l, i) => i !== at && i !== at + 1 && l.trim() && !/^\s*Faster\s+Smarter\s*$/.test(l)) }
  })
  async function slide(to: number) { for (let i = 0; i < 12 && scale && scale.now !== to; i++) { await menus.press(id, to > scale.now ? 'right' : 'left'); show(menus.look(id)) } }
  const drawn = (l: string) => /\S\s{3,}\S|[─█▲▀▄│╌]/.test(l)
  async function act(what: Doing) {
    // Muntin has an editor of its own.
    const file = command === '/memory' && what.do === 'pick' ? /Saved in (\S.*)$/.exec(`${what.item.value} ${what.item.more}`)?.[1]?.trim() : undefined
    if (file && s) {
      const [found] = await call('find_files', { folder: s.folder, names: [file], seen: [] }).catch(() => [])
      if (found?.length === 1) { close(); store.openFound(found[0]!); return }
    }
    await step(() => menus.drive(id, what))
  }
  const name = (t: string) => t[0]!.toUpperCase() + t.slice(1)
  const close = () => (store.menu = null)
  /** The terminal in this window, for what can't be shown in another way. It works with every version of Claude Code. */
  function terminal() { open = mirror = true }
  function show(m: Look | null) {
    if (gone) return
    if (!m) { if (!mirror) close(); return }
    if (mirror) return
    // Some lead to a screen that takes typing.
    if (!fits(m)) return terminal()
    look = m
  }
  async function step(go: () => Promise<unknown>) {
    busy = true; error = ''
    try { await go(); show(menus.look(id)) } catch (e) { error = String(e) }
    busy = false
  }
  // An answer can arrive in parts, and a menu can close by itself.
  $effect(() => {
    const timer = setInterval(() => {
      // A question before it starts, or a start that failed, is shown elsewhere.
      if (wait) { if (s?.blocked || (s?.run === 'off' && ++done > 8)) close(); return }
      if (mirror) { done = menus.boxed(id) ? done + 1 : 0; if (done > 2 && !stay) close(); return }
      if (!open || busy || error) return
      const m = menus.look(id)
      if (JSON.stringify(m) !== JSON.stringify(look)) show(m)
    }, 300)
    return () => { gone = true; clearInterval(timer); if (open) void menus.closeMenu(id) }
  })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(close)}>
  <div class={['box', { wide: mirror, set: screen?.kind === 'panel' }]} transition:pop|global role="dialog" aria-modal="true" aria-label={command} tabindex="-1" {@attach focus}>
    <h2>{typeof title === 'string' ? title : title[0]}{#if typeof title !== 'string' && title.length > 1}<small>{title.slice(1).join(', ')}</small>{/if}</h2>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if wait}
      <p role="status">{waking ? `Waking “${s?.title}”…` : 'One moment…'}</p>
      <div class="acts"><button class="btn" onclick={close}>Cancel</button></div>
    {:else if said}
      <div class="scroll text">{#each said.split('\n') as l}<p class={{ gap: !l }}>{l.trim()}</p>{/each}</div>
      <div class="acts"><button class="btn" onclick={close}>Close</button></div>
    {:else if mirror && s}
      <div class="screen">{#await import('./Terminal.svelte') then T}<T.default {s} bare />{/await}</div>
      <div class="acts"><p>{stay ? 'This is what Claude Code shows.' : 'Use the keys named above. It closes by itself when it is done.'}</p><button class="btn end" onclick={close}>Close</button></div>
    {:else if remote}
      <p>Continue “{s?.title}” in the Claude app on your phone, or at claude.ai. It works while this computer is on.</p>
      <p class="url">{remote}</p>
      <div class="acts"><button class="btn go" onclick={() => copy(remote)}>Copy link</button><button class="btn" onclick={() => { store.driver?.link(remote); close() }}>Open in browser</button><button class="btn" onclick={() => { close(); store.driver?.command(id, '/remote-control') }}>QR code or turn off</button><button class="btn" onclick={close}>Close</button></div>
    {:else if screen && screen.kind !== 'servers'}
      {#if screen.kind === 'options'}
        {#if screen.fields.length}<dl>{#each screen.fields as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>{/if}
        {#if screen.art.length}<pre class="art" aria-label="QR code">{screen.art.join('\n')}</pre>{/if}
        {#each screen.notes as n}<p>{n}</p>{/each}
        <div class="list scroll">{#each screen.options as o (o)}{const [what, ...more] = $derived(o.split(/\s{2,}/))}<button class="pick" disabled={busy} onclick={() => step(() => menus.choose(id, o))}><b>{what}</b>{#if more.length}<small>{more.join(' ')}</small>{/if}</button>{/each}</div>
      {:else if screen.kind === 'panel'}{#key `${screen.title} ${screen.tab}`}<Panel p={screen} keys={look!.keys} {busy} {act} />{/key}
      {:else if scale}
        <div class="scale" role="group" aria-label={screen.title}>{#each scale.words as w, i (w)}<button aria-pressed={i === scale.now} disabled={busy} onclick={() => step(() => slide(i))}>{name(w)}</button>{/each}</div>
        {#each scale.rest as l}<p>{l.trim()}</p>{/each}
      {:else if screen.lines.some(drawn)}<pre class="scroll">{screen.lines.join('\n')}</pre>
      {:else}<div class="scroll text">{#each screen.lines as l}<p class={{ gap: !l }}>{l}</p>{/each}</div>{/if}
      <div class="acts">
        {#if sides && !scale}<button class="btn" aria-label="{name(sides)}, left" disabled={busy} onclick={() => step(() => menus.press(id, 'left'))}>←</button><button class="btn" aria-label="{name(sides)}, right" disabled={busy} onclick={() => step(() => menus.press(id, 'right'))}>→</button>{/if}
        {#if enter}<button class="btn go" disabled={busy} onclick={() => step(() => menus.press(id, 'enter'))}>{name(enter)}</button>{/if}
        {#each letters as [k, does] (k)}<button class="btn" disabled={busy} onclick={() => step(() => menus.press(id, k))}>{name(does)}</button>{/each}
        <button class="btn" onclick={close}>Close</button><button class="link" onclick={terminal}><Icon name="terminal" />As in the terminal</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: fit-content; min-width: min(480px, 100%); max-width: min(900px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  .set { width: min(680px, 100%); overflow: auto; scrollbar-width: thin; } .text { display: grid; gap: 4px; min-height: 0; } .text p { color: var(--ink); } .gap { height: 8px; }
  .scale { display: flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 10px; } .scale button { flex: 1; min-height: 34px; padding: 0 14px; border-radius: 7px; font-size: 14.5px; } .scale button:hover { background: var(--soft); } .scale [aria-pressed=true] { background: var(--accent); color: var(--accent-ink); font-weight: 600; }
  .wide { width: min(980px, 100%); } .screen { display: flex; flex-direction: column; height: min(560px, calc(100vh - 300px)); border-radius: var(--r); overflow: hidden; } .end { margin-left: auto; }
  h2 { margin: 0; font-size: 18px; } h2 small { margin-left: 12px; font-size: 13.5px; font-weight: 420; color: var(--dim); } p { margin: 0; max-width: 64ch; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); } .url { font: 13px/1.6 var(--mono); color: var(--ink); user-select: text; }
  pre { margin: 0; min-height: 0; overflow: auto; font: 13.5px/1.6 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; } .art { align-self: center; white-space: pre; padding: 12px; font: 12px/1 Consolas, Menlo, monospace; background: #fff; color: #000; border-radius: var(--r); }
  .list { margin: 0 -10px; min-height: 0; } .pick { display: block; width: 100%; padding: 8px 10px; border-radius: 8px; text-align: left; } .pick:hover, .pick:focus-visible { background: var(--soft); } b { font-weight: 600; } .pick small { display: block; font-size: 13.5px; color: var(--dim); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 5px 18px; margin: 0; font-size: 14.5px; } dt { color: var(--dim); } dd { margin: 0; overflow-wrap: anywhere; }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .link { display: flex; align-items: center; gap: 6px; margin-left: auto; padding-left: 12px; font-size: 13.5px; color: var(--dim); } .link:hover { color: var(--ink); text-decoration: underline; }
</style>
