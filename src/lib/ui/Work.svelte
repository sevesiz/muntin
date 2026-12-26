<!-- What the sessions are working on, above its message box. -->
<script lang="ts">
  import { flip } from 'svelte/animate'
  import { dropWork, newManager } from '../manager.svelte'
  import { glide, pop } from '../motion'
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import Allow from './Allow.svelte'
  import Icon from './Icon.svelte'
  import Panes from './Panes.svelte'
  /** `room`: in the narrow chat it stands at the top as a list that folds. */
  let { room = false }: { room?: boolean } = $props()
  const order = { needs: 0, working: 1, stopped: 2, done: 3 }, label = { needs: 'Needs you', working: 'Working', stopped: 'Stopped', done: 'Done' }
  const list = $derived(prefs.work.filter((w) => store.get(w.session) && !(w.own && w.state === 'done' && w.told)).toSorted((a, b) => order[a.state] - order[b.state] || b.at - a.at).slice(0, 12))
  const asks = $derived(list.flatMap((w) => { const s = store.get(w.session); return w.state === 'needs' && s?.ask?.blocks.some((b) => b.t === 'ask') ? [s] : [] }))
  const need = $derived(list.filter((w) => w.state === 'needs').length)
  const sum = $derived(need ? `${need} ${need === 1 ? 'needs' : 'need'} you` : `${list.length} ${list.length === 1 ? 'session' : 'sessions'}`)
  /** A request that is shown above needs no row as well. */
  const rows = $derived(room ? list.filter((w) => !asks.slice(0, 2).some((s) => s.id === w.session)) : list)
</script>

{#if !room || list.length}<section class={{ room }} aria-label="Work in progress">
  {#if room && list.length}<button class="sum" aria-expanded={!prefs.workFolded} onclick={() => { prefs.workFolded = !prefs.workFolded; savePrefs() }}><Icon name={prefs.workFolded ? 'right' : 'down'} />{sum}</button>{/if}
  {#each asks.slice(0, 2) as s (s.id)}<div class="need" transition:pop><small>{s.title}</small><Allow {s} /></div>{/each}
  {#if !room || (rows.length && !prefs.workFolded)}<div class="list scroll">
    {#each rows as w (w.session)}
      <span class={['one', w.state]} animate:flip={glide()} in:pop><button title={w.said ?? w.words} onclick={(e) => store.openPeek({ kind: 'session', id: w.session }, true, e.currentTarget.getBoundingClientRect())}>{#if w.state === 'working' && !room}<Panes />{/if}<b>{store.get(w.session)?.title}</b><i>{label[w.state]}</i></button>
        {#if w.state !== 'working'}<button class="x" aria-label="Remove {w.title} from this list" title="Remove from this list. The session stays." onclick={() => dropWork(w.session)}><Icon name="close" /></button>{/if}</span>
    {:else}<p>The manager tells you when a session finishes or needs you. Say what should happen next, and it passes that on.</p>{/each}
    {#if !room}<button class="new" title="Its successor sees the list of sessions and work, but not this conversation" onclick={() => newManager()}>Fresh manager</button>{/if}
  </div>{/if}
</section>{/if}

<style>
  section { margin-bottom: 8px; font-size: 13.5px; }
  .list { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; max-height: 96px; overflow-y: auto; }
  .one { display: inline-flex; align-items: center; max-width: 260px; height: 28px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); } .needs { border-color: var(--wait); } .needs i { color: var(--wait); } .stopped i { color: var(--del); }
  .one > :first-child { display: flex; align-items: center; gap: 7px; min-width: 0; height: 100%; padding: 0 9px; } .one:hover { background: var(--soft); }
  b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } i { font-style: normal; color: var(--dim); flex: none; }
  .x { width: 20px; height: 20px; display: grid; place-items: center; margin-right: 4px; border-radius: 5px; color: var(--dim); } .x:hover { color: var(--ink); } .x :global(svg) { width: 10px; height: 10px; }
  p { flex: 1 1 300px; margin: 0; color: var(--dim); } .new { margin-left: auto; color: var(--dim); } .new:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .need small { display: block; margin: 0 2px 4px; color: var(--dim); font-size: 13px; } .need :global(.allow) { margin: 0 0 8px; }
  .room { flex: none; margin: 0; padding: 0 8px 8px; border-bottom: 1px solid var(--line); } .room .need { padding-top: 4px; } .room .need :global(.allow) { margin-bottom: 6px; }
  .sum { display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 8px; text-align: left; font-weight: 600; } .sum :global(svg) { width: 12px; height: 12px; }
  .room .list { display: block; max-height: 132px; } .room .one { display: flex; max-width: none; border: 0; background: none; } .room .one:hover { background: var(--soft); } .room .one > :first-child { flex: 1; } .room .one i { margin-left: auto; }
</style>
