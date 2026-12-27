<!-- Claude Code's own screen, for what Muntin has no window for. The conversation stays above it. -->
<script lang="ts">
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  import Raw from './Raw.svelte'
  let { s }: { s: Session } = $props()
</script>

<section aria-label="Claude Code’s terminal">
  <div class="top"><p role="status">{s.blocked ?? (s.run === 'off' ? 'Claude Code closed. This is what it said.' : 'Claude Code’s own screen')}</p><button onclick={() => store.toggleTerminal(s.id)}>Larger</button>{#if !s.blocked}<button onclick={() => { if (store.driver) store.driver.closeCard(s.id); else store.raw[s.id] = false }}>Close</button>{/if}</div>
  <div class="screen"><Raw {s} card /></div>
</section>

<style>
  section { margin-bottom: 8px; border: 1.5px solid var(--wait); border-radius: calc(var(--r) + 4px); background: var(--panel); overflow: hidden; }
  .top { display: flex; align-items: baseline; gap: 14px; padding: 8px 14px; font-size: 14px; } p { flex: 1; min-width: 0; margin: 0; font-weight: 600; overflow-wrap: anywhere; }
  button { color: var(--dim); } button:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .screen { display: flex; flex-direction: column; height: clamp(120px, calc(var(--high, 60vh) * .58), 520px); }
</style>
