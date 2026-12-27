<script lang="ts">
  import type { Session } from '../types'
  import { prefs } from '../settings.svelte'
  import Icon from './Icon.svelte'
  import Panes from './Panes.svelte'
  let { s }: { s: Session } = $props()
  const who = $derived(s.id === prefs.manager ? 'Manager' : s.agent ? 'Codex' : '')
</script>

{#if s.cloud}<span class="cloud"><Icon name="cloud" />{s.cloud.word}</span>{:else if s.status !== 'idle'}<span class={s.status}>{#if who}<i>{who}</i>{/if}{#if s.status === 'waiting'}Needs you{:else}<Panes />Working{/if}</span>{:else}<span>{#if who}<i>{who}</i>{/if}</span>{/if}

<style>
  span { font-size: 13px; font-weight: 600; white-space: nowrap; }
  .waiting { color: var(--wait); }
  .running, .cloud { color: var(--dim); } .cloud { display: inline-flex; align-items: center; gap: 6px; }
  i { font-style: normal; font-weight: 550; color: var(--dim); } .waiting i, .running i { margin-right: 8px; }
</style>
