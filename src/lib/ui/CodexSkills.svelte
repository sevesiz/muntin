<!-- The skills Codex knows in a session's folder: use one, or turn it on or off. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { backdrop } from '../backdrop'
  import { codexSkills, type Skill } from '../codex.svelte'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  const { id } = untrack(() => store.menu!), folder = untrack(() => store.get(id)!.folder)
  let list = $state<Skill[]>([]), errors = $state<string[]>([]), busy = $state(true), error = $state(''), q = $state('')
  const hits = $derived(list.filter((x) => `${x.name} ${x.does}`.toLowerCase().includes(q.trim().toLowerCase())))
  const groups = $derived([...new Set(hits.map((x) => x.from))].map((g) => [g, hits.filter((x) => x.from === g)] as const))
  async function load() {
    error = ''
    try { const r = await codexSkills.list(folder, true); list = r.skills; errors = r.errors } catch (e) { error = String(e) }
    busy = false
  }
  async function turn(x: Skill) {
    x.on = !x.on; error = ''
    try { await codexSkills.turn(x.path, x.on) } catch (e) { x.on = !x.on; error = String(e) }
  }
  function use(x: Skill) {
    store.drafts[id] = `$${x.name} ${store.drafts[id] ?? ''}`
    store.menu = null
    setTimeout(() => document.getElementById(`in-${id}`)?.focus())
  }
  $effect(() => { void untrack(load) })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.menu = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Skills" tabindex="-1" {@attach focus}>
    <h2>Skills</h2>
    <p>Choose one to put it in your message, or type $ in the message box. The switch applies to every Codex session.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if list.length > 8}<input class="field" id="skill-q" aria-label="Search skills" placeholder="Search {list.length} skills" bind:value={q} />{/if}
    {#if busy}<p role="status">Reading the skills…</p>{:else}
      <div class="list scroll">
        {#each groups as [name, all] (name)}<h3>{name}</h3>
          {#each all as x (x.path)}<div class="row"><button class="pick" disabled={!x.on} title={x.does} onclick={() => use(x)}><b>{x.name}</b><small>{x.does}</small></button><input type="checkbox" checked={x.on} aria-label="{x.name} is on" onchange={() => turn(x)} /></div>{/each}
        {:else}<p class="none">{q ? 'No skill matches.' : 'Codex has no skills here.'}</p>{/each}
        {#each errors as e}<p class="none error">{e}</p>{/each}
      </div>
    {/if}
    <div class="acts"><button class="btn" onclick={() => (store.menu = null)}>Close</button></div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(600px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  h2 { margin: 0; font-size: 18px; } h3 { margin: 10px 10px 2px; font-size: 13.5px; font-weight: 600; color: var(--dim); } p { margin: 0; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .error { color: var(--del); }
  .list { margin: 0 -10px; min-height: 0; } small { font-size: 13.5px; color: var(--dim); } b { font-weight: 550; overflow-wrap: anywhere; }
  .acts { display: flex; align-items: center; gap: 8px; }
  .row { display: flex; align-items: center; gap: 12px; padding-right: 10px; border-radius: 8px; } .row:hover, .row:focus-within { background: var(--soft); } .row input { flex: none; width: 17px; height: 17px; margin: 0; accent-color: var(--accent); }
  .pick { flex: 1; min-width: 0; display: grid; gap: 1px; padding: 7px 0 7px 10px; text-align: left; } .pick:disabled { opacity: .5; cursor: default; } .pick small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .none { padding: 4px 10px; }
</style>
