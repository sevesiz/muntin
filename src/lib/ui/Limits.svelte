<!-- How much of each limit is used, and when it would run out at this pace. -->
<script lang="ts">
  import { clock, forecast, long, over, told } from '../limits'
  import { time } from '../limits.svelte'
  import { store } from '../store.svelte'
  const mine = $derived(store.limits.filter((l) => l.agent === 'claude' || store.codex.on))
  const both = $derived(new Set(mine.map((l) => l.agent)).size > 1)
  const list = $derived(mine.map((l) => {
    const now = time.now, done = over(l, now), used = done ? 0 : Math.round(l.used), f = forecast(l, now)
    return {
      key: l.key, done, used, soon: !!f && 'full' in f, then: f ? ('full' in f ? 100 : f.left) : used, says: told(l, now),
      name: both ? `${l.agent === 'codex' ? 'Codex' : 'Claude'}, ${l.name.replace(/^W/, 'w')}` : l.name,
      when: [l.reset ? `Resets ${clock(l.reset, now)}, in ${long(l.reset - now)}.` : '', now - l.at > 15 * 60_000 ? `Read ${long(now - l.at)} ago.` : ''].join(' '),
    }
  }))
</script>

{#if !mine.some((l) => l.agent === 'claude')}<p class="off">Claude’s limits appear after the first reply from a session that Muntin runs.</p>{/if}
{#each list as l (l.key)}
  <div class="meter"><b>{l.name}</b><span class="v">{l.used}%</span>
    <div class="track" role="meter" aria-label={l.name} aria-valuenow={l.used} aria-valuemin="0" aria-valuemax="100">{#if l.then > l.used}<i class={['then', { high: l.then >= 100 }]} style:width="{l.then}%"></i>{/if}<i class={{ high: l.used >= 80 }} style:width="{l.used}%"></i></div>
    {#if l.done}<small>It has reset. The new number comes with the next reply.</small>
    {:else}
      {#if l.says}<small class={{ soon: l.soon }}>{l.says}</small>{/if}
      <small>{l.when}</small>{/if}
  </div>
{/each}
<button class="more" onclick={() => store.openMonitor('history')}>See where the tokens went</button>

<style>
  .off { color: var(--dim); margin: 0 0 14px; } small { color: var(--dim); font-size: 13px; }
  .meter { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; margin-bottom: 18px; } .meter b { font-weight: 600; } .v { font-variant-numeric: tabular-nums; }
  .track, small { grid-column: 1 / -1; } .soon { color: var(--wait); font-weight: 600; }
  .track { position: relative; height: 7px; border-radius: 4px; background: var(--soft); overflow: hidden; }
  i { position: absolute; inset: 0 auto 0 0; background: var(--accent); border-radius: 4px; transition: width .5s cubic-bezier(.2,.8,.2,1), background .3s; @starting-style { width: 0 !important; } } .high { background: var(--wait); } .then { opacity: .3; }
  .more { font-weight: 600; min-height: 28px; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--dim); } .more:hover { text-decoration-color: currentColor; }
</style>
