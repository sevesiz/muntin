<!-- Says that a session went on through an update and still runs on the version before it. -->
<script lang="ts">
  import { later } from '../activity'
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  let { s }: { s: Session } = $props()
  /** Those that lose nothing by it. */
  const all = $derived(store.older().filter((x) => !x.restart && !x.remote && !later(x)))
  const lost = $derived([s.remote && 'Remote Control turns off', later(s) && 'what it set for later is lost'].filter(Boolean).join(', and '))
</script>

<div class="older" role="note">
  <span>{#if s.restart}Moves to Muntin {store.update.version} {s.behind ? 'when its background command has ended' : 'when the current work finishes'}.{:else}Still runs on Muntin {s.old}, so newer tools are missing. Moving keeps the conversation.{#if lost} But {lost}.{/if}{/if}</span>
  {#if !s.restart}<div>
    <button class="btn" onclick={() => store.driver?.renew([s.id])}>Move to {store.update.version}</button>
    {#if all.length > 1}<button class="btn" title="Those that work move when they finish. Ones with Remote Control or something set for later stay." onclick={() => store.driver?.renew(all.map((x) => x.id))}>Move all {all.length}</button>{/if}
    <button class="btn" onclick={() => (store.keepOld[s.id] = true)}>Not now</button>
  </div>{/if}
</div>

<style>
  .older { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; margin-bottom: 8px; padding: 8px 14px; border-radius: calc(var(--r) + 4px); background: var(--soft); color: var(--dim); font-size: 14px; }
  span { flex: 1 1 240px; } div div { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
