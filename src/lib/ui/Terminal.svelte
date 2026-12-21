<script lang="ts">
  import { tabOf } from '../live.svelte'
  import { store } from '../store.svelte'
  import { prefs } from '../settings.svelte'
  import { themes } from '../themes'
  import { paintTerminal, showTerminal } from '../terminals'
  import type { Session } from '../types'
  let { s }: { s: Session } = $props()
  const tab = $derived(tabOf(s.id))
  const dark = $derived((themes[prefs.palette] ?? themes.muntin).dark)
  $effect(() => { if (tab) paintTerminal(tab, dark[0], dark[3]) })
</script>

<div class="bar"><span>{s.blocked ?? (s.run === 'starting' ? 'Starting Claude Code' : 'Claude Code in the terminal')}</span><button onclick={() => (store.raw[s.id] = false)}>Back to conversation</button></div>
{#key tab}
  <div class="term" data-tab={tab} style:background={dark[0]} {@attach (el) => (tab ? showTerminal(tab, el) : undefined)}></div>
{/key}

<style>
  .bar { display: flex; justify-content: space-between; gap: 12px; padding: 6px 16px; font-size: 13.5px; color: var(--dim); flex: none; }
  button { color: var(--ink); font-weight: 600; white-space: nowrap; } button:hover { text-decoration: underline; }
  .term { flex: 1; min-height: 0; padding: 10px 0 6px 12px; overflow: hidden; }
</style>
