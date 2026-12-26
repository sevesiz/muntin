<!-- Claude Code's /mcp menu: the servers of one session. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { untrack } from 'svelte'
  import type { Screen, Server } from '../menus'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  const { id } = untrack(() => store.menu!), menus = store.menus
  let list = $state.raw<Server[]>([]), screen = $state.raw<Screen | null>(null), busy = $state('Reading the servers'), error = $state(''), q = $state(''), said = $state('')
  let open = false, gone = false
  const health = (m: string) => (/[✔✓]/.test(m) ? 'Connected' : /[✘✗×]/.test(m) ? 'Failed' : /[!△⚠]/.test(m) ? 'Needs sign-in' : /[◯○]/.test(m) ? 'Off' : 'Connecting')
  const hits = $derived(list.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())))
  /** What needs attention comes first. */
  const groups = $derived((['Failed', 'Needs sign-in', 'Connecting', 'Connected', 'Off'] as const).map((g) => [g, hits.filter((x) => health(x.mark) === g)] as const).filter(([, l]) => l.length))
  /** A long list shows a part at a time, so what isn't on show is kept. */
  const merge = (m: Server[]) => (m.length >= list.length ? m : list.map((x) => m.find((y) => y.name === x.name) ?? x))
  function show(m: Screen | null) { screen = m; if (m?.kind === 'servers') list = merge(m.servers) }
  async function load() {
    busy = 'Reading the servers'; error = ''
    try { const m = await menus.openMenu(id, '/mcp'); open = true; if (gone) return void menus.closeMenu(id); show(m) } catch (e) { error = String(e); screen = null }
    busy = ''
  }
  async function step(go: () => Promise<Screen | null>, note = 'One moment') {
    busy = note; error = ''
    try { const m = await go(); if (m) show(m); else { open = false; said = 'Done.'; await menus.closeMenu(id); await load() } } catch (e) { error = String(e) }
    busy = ''
  }
  // Some screens change by themselves, such as while a browser window asks for sign-in.
  $effect(() => {
    void untrack(load)
    const timer = setInterval(() => {
      if (busy || !open || error) return
      const at = menus.look(id)?.screen, m = at && at.kind !== 'panel' ? at : null
      if (m && JSON.stringify(m) !== JSON.stringify(screen)) show(m); else if (!m) { open = false; void menus.closeMenu(id).then(load) }
    }, 700)
    return () => { gone = true; clearInterval(timer); if (open) void menus.closeMenu(id) }
  })
  const back = () => step(() => menus.menuBack(id), 'Going back')
  function terminal() { open = false; menus.showMenu(id); store.menu = null }
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.menu = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="MCP servers" tabindex="-1" {@attach focus}>
    <h2>{screen && screen.kind !== 'servers' ? screen.title : 'MCP servers'}</h2>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if busy && !(screen?.kind === 'servers' && list.length)}<p role="status">{busy}…</p>
    {:else if screen?.kind === 'servers'}
      <p>Tools that Claude can use in “{store.get(id)?.title}”.</p>
      {#if list.length > 8}<input class="field" id="mcp-q" aria-label="Search servers" placeholder="Search {list.length} servers" bind:value={q} />{/if}
      <div class="list scroll" aria-busy={!!busy}>
        {#each groups as [name, all] (name)}<h3>{name}</h3>
          {#each all as x (x.name)}<button class="pick" disabled={!!busy} onclick={() => step(() => menus.choose(id, x.name), 'Reading the server')}><i class={{ ok: name === 'Connected', bad: name === 'Failed', wait: name === 'Needs sign-in' }}></i><b>{x.name}</b><small>{x.info}</small></button>{/each}
        {:else}<p>{q ? 'No server matches.' : 'No servers are set up.'}</p>{/each}
      </div>
    {:else if screen}
      {#if screen.kind === 'options'}
        {#if screen.fields.length}<dl>{#each screen.fields as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>{/if}
        {#each screen.notes.filter((n) => n !== 'MCP server') as n}<p>{n}</p>{/each}
        <div class={['list', 'scroll', { few: screen.options.length < 8 }]}>{#each screen.options.filter((o) => o !== 'Back') as o (o)}<button class="pick" onclick={() => step(() => menus.choose(id, o))}><b>{o}</b></button>{/each}</div>
      {:else}<div class="scroll text">{#each screen.lines as l}<p>{l}</p>{/each}</div>{/if}
    {/if}
    <div class="acts">{#if screen && screen.kind !== 'servers'}<button class="btn" disabled={!!busy} onclick={back}>Back</button>{/if}{#if error && !screen}<button class="btn" onclick={load}>Try again</button>{/if}<button class="btn" onclick={() => (store.menu = null)}>Close</button>{#if screen && !busy}<button class="link" onclick={terminal}>Show in terminal</button>{/if}<span role="status" class="hide">{said}</span></div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(560px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  h2 { margin: 0; font-size: 18px; } h3 { margin: 10px 10px 2px; font-size: 13.5px; font-weight: 600; color: var(--dim); } p { margin: 0; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); }
  .list { margin: 0 -10px; min-height: 0; } .pick { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 10px; border-radius: 8px; text-align: left; } .pick:hover, .pick:focus-visible { background: var(--soft); } b { flex: 1; font-weight: 550; overflow-wrap: anywhere; } small { font-size: 13.5px; color: var(--dim); }
  i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dim); } .ok { background: var(--add); } .bad { background: var(--del); } .wait { background: var(--wait); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 5px 18px; margin: 0; font-size: 14.5px; } dt { color: var(--dim); } dd { margin: 0; overflow-wrap: anywhere; }
  .acts { display: flex; align-items: center; gap: 8px; } .link { margin-left: auto; font-size: 13.5px; color: var(--dim); } .link:hover { color: var(--ink); text-decoration: underline; } .hide { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
</style>
