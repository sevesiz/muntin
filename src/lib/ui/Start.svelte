<!-- What Muntin shows when it opens: load sessions on one side, start a new one on the other. -->
<script lang="ts">
  import { flip } from 'svelte/animate'
  import { SLOTS } from '../layout'
  import { fade, glide } from '../motion'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base } from '../types'
  import AgentChoice from './AgentChoice.svelte'
  import Mark from './Mark.svelte'
  import Status from './Status.svelte'

  const here = $derived(store.start?.folder)
  let most = $state(100)
  let q = $state(''), chosen = $state<string[]>([])
  const old = $derived(store.sessions.filter((s) => !s.fresh))
  const hits = $derived.by(() => {
    // Newest first, after the pinned ones.
    const all = old.filter((s) => `${s.title} ${s.folder}`.toLowerCase().includes(q.trim().toLowerCase()))
    return [...all.filter((s) => prefs.pinned.includes(s.id)), ...all.filter((s) => !prefs.pinned.includes(s.id))]
  })
  const recent = $derived([...new Set(old.map((s) => s.folder))].filter((f) => f !== here).slice(0, 6))
  /** Sessions in the layout from last time, which waits underneath. */
  const last = $derived(store.shown.flatMap((c) => (c?.kind === 'session' ? [store.get(c.id)] : [])).filter((s) => s && !s.fresh))

  function toggle(id: string) {
    if (chosen.includes(id)) chosen = chosen.filter((c) => c !== id)
    else if (chosen.length < SLOTS) chosen = [...chosen, id]
  }
  const open = (ids: string[]) => { if (ids.length) store.openMany(ids, false) }
  function key(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    open(chosen.length ? chosen : hits.slice(0, 1).map((s) => s.id))
  }
  const focus = (el: HTMLInputElement) => el.focus()
  let naming = $state(false), name = $state('')
  const today = new Date().toLocaleDateString('sv') // 2026-01-31
</script>

<div class="start" out:fade>
  <section aria-labelledby="start-load">
    <h2 id="start-load">Load sessions</h2>
    {#if last.length}
      <button class="last" onclick={() => (store.start = null)}><b>Continue where you left off</b><span>{last.map((s) => s!.title).join(', ')}</span></button>
    {/if}
    <input class="field" id="start-q" {@attach focus} bind:value={q} onkeydown={key} aria-label="Search sessions" oninput={() => (most = 100)} placeholder="Search sessions in every folder" />
    <div class="list scroll">
      {#each hits.slice(0, most) as s (s.id)}
        <label class={['item', { sel: chosen.includes(s.id) }]} animate:flip={glide()} ondblclick={() => open([...new Set([...chosen, s.id])])}>
          <input type="checkbox" checked={chosen.includes(s.id)} disabled={chosen.length >= SLOTS && !chosen.includes(s.id)} onchange={() => toggle(s.id)} />
          <span class="t">{s.title}</span><Status {s} /><span class="f">{s.folder}</span><span class="w">{s.when}</span>
        </label>
      {:else}<p>{old.length ? `No title or folder matches “${q}”.` : store.ready ? 'No sessions yet. Start one on the right.' : 'Loading sessions'}</p>{/each}
      {#if hits.length > most}<button class="btn more" onclick={() => (most += 300)}>Show {Math.min(300, hits.length - most)} more</button>{/if}
    </div>
    <div class="foot">
      <button class="btn go" disabled={!chosen.length} onclick={() => open(chosen)}>{chosen.length > 1 ? `Open ${chosen.length} together` : 'Open'}</button>
      {#if chosen.length}<button class="btn" onclick={() => (chosen = [])}>Clear</button>{:else}<span>Tick up to {SLOTS}.</span>{/if}
    </div>
  </section>

  <section class="new" aria-labelledby="start-new">
    <div class="mark"><Mark size={56} /></div>
    <h2 id="start-new">New session</h2>
    <AgentChoice />
    {#if here}<button class="path here" onclick={() => store.newSession(here)}><b>In this folder</b><span>{here}</span></button>{/if}
    <button class="path" onclick={() => store.driver?.chooseFolder(prefs.agent)}><b>In another folder</b><span>Choose a folder on this computer</span></button>
    {#if store.home}
      {#if naming}
        <form class="path" onsubmit={(e) => { e.preventDefault(); void store.newWorkspace(name || today) }}><b>In a new folder</b><div><input class="field" id="start-name" aria-label="Name of the new folder" placeholder={today} bind:value={name} {@attach focus} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); naming = false } }} /><button class="btn go">Start</button></div><span>{store.home}\{name.trim() || today}</span></form>
      {:else}<button class="path" onclick={() => (naming = true)}><b>In a new folder</b><span>{store.home}</span></button>{/if}
    {/if}
    {#if recent.length}
      <h3>Recent folders</h3>
      <div class="recent scroll">{#each recent as f (f)}<button title={f} onclick={() => store.newSession(f)}><b>{base(f)}</b><span>{f}</span></button>{/each}</div>
    {/if}
  </section>
</div>

<style>
  .start { position: absolute; inset: 0; z-index: 11; display: grid; grid-template-columns: 1fr 1fr; background: var(--bg); border-top: 1px solid var(--line); }
  section { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 28px clamp(16px, 4vw, 48px) 20px; }
  .new { border-left: 1px solid var(--line); justify-content: safe center; }
  h2 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -.015em; } h3 { margin: 14px 0 -4px; font-size: 14px; font-weight: 650; color: var(--dim); }
  .mark { margin-bottom: 8px; }
  .last, .path { display: grid; gap: 1px; padding: 13px 16px; text-align: left; border: 1.5px solid var(--line); border-radius: 10px; background: var(--panel); transition: border-color .15s, transform .15s; flex: none; }
  .last:hover, .path:hover { border-color: var(--dim); transform: translateY(-1px); } .here { border-color: var(--accent); } .here:hover { border-color: var(--accent); }
  form div { display: flex; gap: 8px; margin: 7px 0 5px; } form input { flex: 1; min-width: 0; }
  button span, form span { font-size: 13.5px; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .list { flex: 1; min-height: 80px; margin: 0 -10px; }
  .item { display: grid; grid-template-columns: 18px 1fr auto; gap: 0 12px; align-items: baseline; padding: 9px 10px; border-radius: var(--r); cursor: pointer; user-select: none; }
  .item:hover { background: var(--soft); } .sel, .sel:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .item input { width: 17px; height: 17px; margin: 0; accent-color: var(--accent); align-self: center; grid-row: span 2; }
  .t { font-weight: 600; overflow-wrap: anywhere; } .f, .w { font-size: 13.5px; color: var(--dim); } .f { overflow-wrap: anywhere; } .w { text-align: right; }
  .foot { display: flex; align-items: center; gap: 8px; min-height: 34px; font-size: 13.5px; color: var(--dim); flex: none; }
  .recent { margin: 0 -10px; } .recent button { display: flex; gap: 12px; align-items: baseline; width: 100%; padding: 7px 10px; border-radius: var(--r); text-align: left; } .recent button:hover { background: var(--soft); } .recent b { font-weight: 600; white-space: nowrap; }
  p { margin: 8px 10px; color: var(--dim); }
  @media (max-width: 720px) { .start { grid-template-columns: 1fr; grid-template-rows: minmax(0, 3fr) minmax(0, 2fr); } .new { border-left: 0; border-top: 1px solid var(--line); overflow: auto; justify-content: flex-start; } .mark { display: none; } section { padding-block: 16px; } }
  .more { margin: 8px 0; }
</style>
