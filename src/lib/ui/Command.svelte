<!-- What one of Claude Code's commands shows: a choice, a text, or the link of Remote Control. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { copy } from '../copy'
  import { untrack } from 'svelte'
  import { fits, type Look } from '../menus'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  import Icon from './Icon.svelte'
  const { id, command = '' } = untrack(() => store.menu!), menus = store.menus
  const s = $derived(store.get(id))
  let look = $state.raw<Look | null>(menus.look(id)), busy = $state(false), error = $state('')
  let open = untrack(() => !!look), gone = false
  const screen = $derived(look?.screen), remote = $derived(!look && command === '/remote-control' ? s?.remote : undefined)
  /** Several tabs stand in the title, with wide gaps. */
  const title = $derived(remote ? 'Remote Control is on' : (screen && 'title' in screen ? screen.title : command).split(/\s{2,}/))
  const key = (k: string) => look?.keys.find(([x]) => x === k)?.[1]
  const sides = $derived(key('←/→')), enter = $derived(screen?.kind === 'text' ? key('enter') : undefined)
  const letters = $derived(screen?.kind === 'text' ? (look?.keys.filter(([k]) => /^[a-z]$/.test(k)) ?? []) : [])
  const name = (t: string) => t[0]!.toUpperCase() + t.slice(1)
  const close = () => (store.menu = null)
  function terminal() { open = false; menus.showMenu(id); close() }
  function show(m: Look | null) {
    if (gone) return
    if (!m) { close(); return }
    // Some lead to a screen that takes typing, which only the terminal can offer.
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
    const timer = setInterval(() => { if (!open || busy || error) return; const m = menus.look(id); if (JSON.stringify(m) !== JSON.stringify(look)) show(m) }, 300)
    return () => { gone = true; clearInterval(timer); if (open) void menus.closeMenu(id) }
  })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(close)}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label={command} tabindex="-1" {@attach focus}>
    <h2>{typeof title === 'string' ? title : title[0]}{#if typeof title !== 'string' && title.length > 1}<small>{title.slice(1).join(', ')}</small>{/if}</h2>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if remote}
      <p>Continue “{s?.title}” in the Claude app on your phone, or at claude.ai. It works while this computer is on.</p>
      <p class="url">{remote}</p>
      <div class="acts"><button class="btn go" onclick={() => copy(remote)}>Copy link</button><button class="btn" onclick={() => { store.driver?.link(remote); close() }}>Open in browser</button><button class="btn" onclick={() => { close(); store.driver?.command(id, '/remote-control') }}>QR code or turn off</button><button class="btn" onclick={close}>Close</button></div>
    {:else if screen && screen.kind !== 'servers'}
      {#if screen.kind === 'options'}
        {#if screen.fields.length}<dl>{#each screen.fields as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>{/if}
        {#if screen.art.length}<pre class="art" aria-label="QR code">{screen.art.join('\n')}</pre>{/if}
        {#each screen.notes as n}<p>{n}</p>{/each}
        <div class="list scroll">{#each screen.options as o (o)}{const [what, ...more] = $derived(o.split(/\s{2,}/))}<button class="pick" disabled={busy} onclick={() => step(() => menus.choose(id, o))}><b>{what}</b>{#if more.length}<small>{more.join(' ')}</small>{/if}</button>{/each}</div>
      {:else}<pre class="scroll">{screen.lines.join('\n')}</pre>{/if}
      <div class="acts">
        {#if sides}<button class="btn" aria-label="{name(sides)}, left" disabled={busy} onclick={() => step(() => menus.press(id, 'left'))}>←</button><button class="btn" aria-label="{name(sides)}, right" disabled={busy} onclick={() => step(() => menus.press(id, 'right'))}>→</button>{/if}
        {#if enter}<button class="btn go" disabled={busy} onclick={() => step(() => menus.press(id, 'enter'))}>{name(enter)}</button>{/if}
        {#each letters as [k, does] (k)}<button class="btn" disabled={busy} onclick={() => step(() => menus.press(id, k))}>{name(does)}</button>{/each}
        <button class="btn" onclick={close}>Close</button><button class="link" onclick={terminal}><Icon name="terminal" />Show in terminal</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: fit-content; min-width: min(480px, 100%); max-width: min(900px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  h2 { margin: 0; font-size: 18px; } h2 small { margin-left: 12px; font-size: 13.5px; font-weight: 420; color: var(--dim); } p { margin: 0; max-width: 64ch; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); } .url { font: 13px/1.6 var(--mono); color: var(--ink); user-select: text; }
  pre { margin: 0; min-height: 0; overflow: auto; font: 13.5px/1.6 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; } .art { align-self: center; white-space: pre; padding: 12px; font: 12px/1 Consolas, Menlo, monospace; background: #fff; color: #000; border-radius: var(--r); }
  .list { margin: 0 -10px; min-height: 0; } .pick { display: block; width: 100%; padding: 8px 10px; border-radius: 8px; text-align: left; } .pick:hover, .pick:focus-visible { background: var(--soft); } b { font-weight: 600; } .pick small { display: block; font-size: 13.5px; color: var(--dim); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 5px 18px; margin: 0; font-size: 14.5px; } dt { color: var(--dim); } dd { margin: 0; overflow-wrap: anywhere; }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .link { display: flex; align-items: center; gap: 6px; margin-left: auto; padding-left: 12px; font-size: 13.5px; color: var(--dim); } .link:hover { color: var(--ink); text-decoration: underline; }
</style>
