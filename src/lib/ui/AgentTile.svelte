<!-- An agent as a small chat. Clicking raises its whole conversation. -->
<script lang="ts">
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  import Icon from './Icon.svelte'
  import Panes from './Panes.svelte'
  import Doing from './Doing.svelte'
  let { a, lines = 2 }: { a: Session; lines?: number } = $props()
  const working = $derived(a.status === 'running')
</script>

<button class={['agent', { working }]} onclick={(e) => store.openAgent(a.id, e.currentTarget.getBoundingClientRect())}>
  <span class="top">{#if a.cloud}<Icon name="cloud" />{/if}<b>{a.title}</b><i>{#if working}<Panes />{/if}{a.cloud?.word ?? (working ? 'Working' : 'Finished')}</i></span>
  <small>{[a.kind, a.model?.replace(/^claude-/, '')].filter(Boolean).join(', ')}</small>
  <Doing s={a} lines={working ? lines : 0} />
</button>

<style>
  .agent { display: grid; gap: 3px; align-content: start; width: 100%; padding: 9px 11px; text-align: left; border: 1px solid var(--line); border-radius: var(--r); background: var(--panel); transition: border-color .15s, transform .15s; }
  .agent:hover { border-color: var(--dim); transform: translateY(-1px); }
  .top { display: flex; gap: 8px; font-size: 13.5px; } .top b { flex: 1; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  i { font-style: normal; font-size: 12.5px; color: var(--dim); } .working i { color: var(--accent); font-weight: 600; }
  small { font-size: 12.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .agent :global(.doing) { font-size: 13px; }
</style>
