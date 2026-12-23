<!-- The MCP servers of one Codex session. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { backdrop } from '../backdrop'
  import { codexMcp, type McpServer } from '../codex.svelte'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  const { id } = untrack(() => store.menu!)
  let list = $state.raw<McpServer[]>([]), first = $state(true), working = $state(''), error = $state(''), said = $state(''), q = $state('')
  const hits = $derived(list.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())))
  /** What needs attention comes first. */
  const groups = $derived((['Failed', 'Needs sign-in', 'Connecting', 'Connected', 'Starts when needed', 'Off'] as const).map((g) => [g, hits.filter((x) => x.state === g)] as const).filter(([, l]) => l.length))
  let reading = false, again = false
  async function load() {
    if (reading) { again = true; return }
    reading = true
    try { do { again = false; list = await codexMcp.list(id) } while (again) } catch (e) { error = String(e) }
    reading = false
    first = false
  }
  async function act(name: string, go: () => Promise<unknown>, note = '') {
    working = name; error = ''; said = ''
    try { await go(); said = note; await load() } catch (e) { error = String(e) }
    working = ''
  }
  $effect(() => {
    void untrack(load)
    let timer = 0
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(load, 250) }
    codexMcp.changed.add(soon)
    return () => { clearTimeout(timer); codexMcp.changed.delete(soon) }
  })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.menu = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="MCP servers" tabindex="-1" {@attach focus}>
    <h2>MCP servers</h2>
    <p>Tools that Codex can use in “{store.get(id)?.title}”. Turning a server on or off applies to every Codex session.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if first}<p role="status">Asking the servers. One that doesn’t answer can take a few seconds…</p>{:else}
      {#if list.length > 8}<input class="field" id="mcp-q" aria-label="Search servers" placeholder="Search {list.length} servers" bind:value={q} />{/if}
      <div class="list scroll">
        {#each groups as [name, all] (name)}<h3>{name}</h3>
          {#each all as x (x.name)}<div class="row"><i class={{ ok: name === 'Connected', bad: name === 'Failed', wait: name === 'Needs sign-in' }}></i>
            <div class="what">{#if x.tools.length}<details><summary><b>{x.name}</b><small>{x.tools.length} {x.tools.length === 1 ? 'tool' : 'tools'}</small></summary><ul>{#each x.tools as t}<li><b>{t.name}</b> {t.does}</li>{/each}</ul></details>{:else}<b>{x.name}</b>{/if}{#if x.error && name !== 'Off'}<small class="error">{x.error}</small>{/if}</div>
            {#if x.signIn}<button class="btn" disabled={!!working} onclick={() => act(x.name, () => codexMcp.signIn(id, x.name), 'Finish signing in in your browser.')}>Sign in</button>{/if}
            {#if x.own}<button class="btn" disabled={!!working} onclick={() => act(x.name, () => codexMcp.turn(x.name, name === 'Off'))}>{name === 'Off' ? 'Turn on' : 'Turn off'}</button>{/if}</div>{/each}
        {:else}<p class="none">{q ? 'No server matches.' : 'No servers are set up. Add one with “codex mcp add” in a terminal.'}</p>{/each}
      </div>
    {/if}
    <div class="acts">{#if list.length}<button class="btn" disabled={!!working} onclick={() => act('all', codexMcp.reconnect)}>Connect again</button>{/if}<button class="btn" onclick={() => (store.menu = null)}>Close</button><span role="status">{said}</span></div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(600px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  h2 { margin: 0; font-size: 18px; } h3 { margin: 10px 10px 2px; font-size: 13.5px; font-weight: 600; color: var(--dim); } p { margin: 0; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); }
  .list { margin: 0 -10px; min-height: 0; } small { font-size: 13.5px; color: var(--dim); } b { font-weight: 550; overflow-wrap: anywhere; }
  .acts { display: flex; align-items: center; gap: 8px; }
  .row { display: flex; align-items: flex-start; gap: 10px; padding: 7px 10px; border-radius: 8px; } .row:hover { background: var(--soft); } .row .btn { flex: none; min-height: 28px; padding: 0 10px; font-size: 13.5px; } .what { flex: 1; min-width: 0; display: grid; gap: 2px; padding-top: 2px; }
  i { flex: none; width: 8px; height: 8px; margin-top: 10px; border-radius: 50%; background: var(--dim); } .ok { background: var(--add); } .bad { background: var(--del); } .wait { background: var(--wait); }
  summary { cursor: pointer; } summary small { margin-left: 8px; } ul { margin: 6px 0 4px; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 13.5px; color: var(--dim); } li { overflow-wrap: anywhere; } li b { color: var(--ink); } .none { padding: 4px 10px; } .acts span { color: var(--dim); font-size: 13.5px; } .error { overflow-wrap: anywhere; }
</style>
