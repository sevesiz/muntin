<script lang="ts">
  import { keys, mod } from '../system'
  import { backdrop } from '../backdrop'
  import { fade, pop } from '../motion'
  import { call } from '../files.svelte'
  import { SLOTS } from '../layout'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base, monitorKinds, monitorLabel } from '../types'
  import { openManager } from '../manager.svelte'
  import AgentChoice from './AgentChoice.svelte'
  import Icon from './Icon.svelte'
  import Status from './Status.svelte'
  let q = $state(''), at = $state(0)
  let chosen = $state<string[]>([])
  /** Hundreds of rows at once would take a moment to draw. */
  let most = $state(100)
  /** Sessions whose conversation contains the search, with the sentence. */
  let inside = $state.raw<Map<string, string> | null>(null)
  let looking = $state(false), failed = $state('')
  let list = $state<HTMLElement>()
  let anchor = 0
  const folder = store.current?.folder
  const hits = $derived.by(() => {
    const found = inside
    const all = found ? store.sessions.filter((s) => found.has(s.id)) : store.sessions.filter((s) => `${s.title} ${s.folder}`.toLowerCase().includes(q.trim().toLowerCase()))
    return [...all.filter((s) => prefs.pinned.includes(s.id)), ...all.filter((s) => !prefs.pinned.includes(s.id))]
  })
  const searchable = $derived(q.trim().length >= 2 && !inside)
  const boards = $derived(inside ? [] : monitorKinds.filter((v) => monitorLabel[v].toLowerCase().includes(q.trim().toLowerCase())))
  const pick = (id: string) => store.show(id, store.switcher ?? 'replace')
  function toggle(i: number, range = false) {
    const id = hits[i]!.id
    if (range) { const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)]; chosen = [...new Set([...chosen, ...hits.slice(a, b + 1).map((s) => s.id)])].slice(0, SLOTS); return }
    anchor = i
    if (chosen.includes(id)) chosen = chosen.filter((c) => c !== id)
    else if (chosen.length < SLOTS) chosen = [...chosen, id]
  }
  function click(e: MouseEvent, i: number) { if (mod(e) || e.shiftKey) toggle(i, e.shiftKey); else pick(hits[i]!.id) }
  async function search() {
    const asked = q.trim()
    looking = true
    failed = ''
    try { const r = await call('search_sessions', { query: asked }); if (q.trim() === asked) { inside = new Map(r.map((h) => [h.id, h.text])); at = 0 } }
    catch (e) { failed = String(e) }
    looking = false
  }
  function key(e: KeyboardEvent) {
    if (e.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      at = Math.max(0, Math.min(at + (e.key === 'ArrowDown' ? 1 : -1), Math.min(hits.length, most) - 1))
      list?.querySelectorAll('.item')[at]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (mod(e)) { if (hits[at]) toggle(at) }
      else if (chosen.length) store.openMany(chosen, store.switcher === 'split')
      else if (hits[at]) pick(hits[at]!.id)
      else if (q.trim() && boards[0]) store.showBoard(boards[0])
      else if (searchable && !looking) void search()
    }
  }
  const focus = (el: HTMLInputElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.switcher = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Sessions">
    <input id="sw-q" {@attach focus} bind:value={q} oninput={() => { at = 0; inside = null; most = 100 }} onkeydown={key} aria-label="Search sessions"
      placeholder={store.switcher === 'split' ? 'Open beside this session' : 'Search sessions in every folder'} />
    {#if store.driver && !q}<div class="new"><AgentChoice />{#if folder}<button class="btn" onclick={() => store.newSession(folder)}>New session in {base(folder)}</button>{/if}<button class="btn" onclick={() => store.driver?.chooseFolder(prefs.agent)}>New session in another folder</button><button class="btn" onclick={() => { store.switcher = null; openManager() }}>Manager</button></div>{/if}
    {#if boards.length}<div class="boards"><span>Dashboards</span>{#each boards as v (v)}<button onclick={() => store.showBoard(v)}>{monitorLabel[v]}</button>{/each}</div>{/if}
    <div class="list scroll" bind:this={list}>
      {#each hits.slice(0, most) as s, i (s.id)}
        <div class={['item', { on: i === at, sel: chosen.includes(s.id) }]} role="group" aria-label={s.title} oncontextmenu={(e) => store.openPanel(e, s.id)} onpointermove={() => (at = i)}>
          <input type="checkbox" aria-label="Select {s.title}" checked={chosen.includes(s.id)} disabled={chosen.length >= SLOTS && !chosen.includes(s.id)} onclick={(e) => toggle(i, e.shiftKey)} />
          <button class="main" onclick={(e) => click(e, i)}>
            <span class="t">{s.title}</span><Status {s} /><span class="f">{inside?.get(s.id) ?? s.folder}{#if store.inCloud(s.id)}, {store.inCloud(s.id)} in the cloud{/if}</span><span class="w">{s.when}</span>
          </button>
          <button class={['icon pin', { yes: prefs.pinned.includes(s.id) }]} aria-label="{prefs.pinned.includes(s.id) ? 'Unpin' : 'Pin'} {s.title}" onclick={() => store.togglePin(s.id)}><Icon name="pin" /></button>
        </div>
      {:else}<p>{inside ? `No conversation contains “${q}”.` : `No title or folder matches “${q}”.`}</p>{/each}
      {#if hits.length > most}<button class="btn deep" onclick={() => (most += 300)}>Show {Math.min(300, hits.length - most)} more</button>{/if}
      {#if looking}<p>Searching every conversation</p>{:else if failed}<p>{failed}</p>{:else if searchable}<button class="btn deep" onclick={search}>Search inside conversations for “{q.trim()}”</button>{/if}
    </div>
    <div class="foot">
      {#if chosen.length}
        <button class="btn go" onclick={() => store.openMany(chosen, false)}>Open {chosen.length} together</button>
        <button class="btn" onclick={() => store.openMany(chosen, true)}>Add to what’s open</button>
        <button class="btn" onclick={() => (chosen = [])}>Clear</button>
      {:else}<span>To open several, tick them or press {keys('Ctrl Enter')}. Up to {SLOTS}.</span>{/if}
    </div>
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; justify-items: center; align-items: start; padding: 72px 16px 16px; }
  .box { width: min(660px, 100%); max-height: 74vh; display: flex; flex-direction: column; background: var(--panel); color: var(--ink); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); overflow: hidden; }
  #sw-q { border: 0; outline: 0; background: none; padding: 16px 18px; font-size: 17px; border-bottom: 1px solid var(--line); flex: none; }
  #sw-q::placeholder { color: var(--dim); opacity: 1; }
  .new { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 14px 4px; }
  .boards { display: flex; flex-wrap: wrap; gap: 2px 14px; padding: 9px 18px 2px; font-size: 13.5px; flex: none; } .boards span { color: var(--dim); } .boards button:hover { text-decoration: underline; }
  .list { padding: 6px; flex: 1; min-height: 0; }
  .item { display: flex; align-items: center; border-radius: var(--r); padding-left: 12px; }
  .item input { width: 17px; height: 17px; margin: 0; flex: none; accent-color: var(--accent); }
  .main { flex: 1; display: grid; grid-template-columns: 1fr auto; gap: 0 12px; text-align: left; padding: 9px 4px 9px 12px; }
  .on { background: var(--soft); } .sel { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .t { font-weight: 600; overflow-wrap: anywhere; }
  .f, .w { font-size: 13.5px; color: var(--dim); } .f { overflow-wrap: anywhere; }
  .w { text-align: right; }
  .pin { opacity: 0; } .item:hover .pin, .on .pin, .pin:focus-visible { opacity: 1; } .pin.yes { opacity: 1; color: var(--accent); }
  p { padding: 8px 12px; margin: 0; color: var(--dim); } .deep { margin: 6px 12px 8px; white-space: normal; text-align: left; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 14px; min-height: 51px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--dim); flex: none; }
</style>
