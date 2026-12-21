<script lang="ts">
  import { store } from '../store.svelte'
  import AgentTile from './AgentTile.svelte'
  const all = $derived([...store.agents].sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || (b.modified ?? 0) - (a.modified ?? 0)))
  const parents = $derived([...new Set(all.map((a) => a.parent!))])
</script>

{#each parents as id (id)}
  <h3>{store.get(id)?.title}</h3>
  <div class="tiles">{#each all.filter((a) => a.parent === id) as a (a.id)}<AgentTile {a} />{/each}</div>
{:else}<p>Agents that open sessions start appear here, with what each one is doing.</p>{/each}

<style>
  h3 { margin: 18px 0 8px; font-size: 14px; } h3:first-child { margin-top: 0; } p { margin: 0; color: var(--dim); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr)); gap: 8px; }
</style>
