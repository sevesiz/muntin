<script lang="ts">
  import type { Session } from '../types'
  import Panes from './Panes.svelte'
  let { s }: { s: Session } = $props()
</script>

{#if s.status !== 'idle'}<span class={s.status}>{#if s.status === 'waiting'}Needs you{:else}<Panes />Working{/if}</span>{:else}<span></span>{/if}

<style>
  span { font-size: 13px; font-weight: 600; white-space: nowrap; }
  .waiting { color: var(--wait); }
  .running { color: var(--dim); }
</style>
