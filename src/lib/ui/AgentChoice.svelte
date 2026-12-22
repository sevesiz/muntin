<!-- Which program a new session runs on. Only there when both can be used. -->
<script lang="ts">
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
</script>

{#if store.codex.on}
  <div class="seg slide" role="group" aria-label="New sessions use">{#each [['claude', 'Claude Code'], ['codex', 'Codex']] as const as [k, name] (k)}<button aria-pressed={prefs.agent === k} onclick={() => { prefs.agent = k; savePrefs() }}>{name}</button>{/each}</div>
{/if}

<style>
  div { display: inline-flex; gap: 4px; justify-self: start; align-self: start; margin-bottom: 12px; padding: 4px; border: 1px solid var(--line); border-radius: calc(var(--r) + 4px); --slide-r: var(--r); --slide: var(--soft); }
  button { padding: 5px 13px; font-size: 14.5px; border-radius: var(--r); color: var(--dim); } button[aria-pressed='true'] { color: var(--ink); }
</style>
