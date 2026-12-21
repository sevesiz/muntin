<script lang="ts">
  import type { Session } from '../types'
  let { s }: { s: Session } = $props()
</script>

{#if s.status !== 'idle'}<span class={s.status}>{s.status === 'waiting' ? 'Needs you' : 'Working'}</span>{:else}<span></span>{/if}

<style>
  span { font-size: 13px; font-weight: 600; white-space: nowrap; }
  .waiting { color: var(--wait); }
  .running { color: var(--dim); animation: p 1.6s ease-in-out infinite; }
  @keyframes p { 50% { opacity: .7; } }
</style>
