<!-- A word next to the pointer that something small has been done. It leaves by itself. -->
<script lang="ts">
  import { pop } from '../motion'
  import { store } from '../store.svelte'
  $effect(() => { if (!store.said) return; const t = setTimeout(() => (store.said = null), 1100); return () => clearTimeout(t) })
</script>

<div role="status">
  {#key store.said}{#if store.said}<span style:left="{Math.min(Math.max(store.said.x, 60), innerWidth - 60)}px" style:top="{Math.max(store.said.y - 44, 6)}px" in:pop={{ y: 6, duration: 130 }} out:pop={{ y: -6, duration: 220 }}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.4 5 8.8l4.6-5.4" /></svg>{store.said.text}</span>{/if}{/key}
</div>

<style>
  span { position: fixed; z-index: 60; translate: -50% 0; display: flex; align-items: center; gap: 7px; padding: 6px 12px 6px 10px; border-radius: 99px; background: var(--ink); color: var(--panel); font-size: 13.5px; font-weight: 600; white-space: nowrap; box-shadow: 0 6px 20px rgb(0 0 0 / .25); pointer-events: none; }
  svg { width: 12px; height: 12px; } path { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 12; animation: draw .28s .05s ease-out backwards; }
  @keyframes draw { from { stroke-dashoffset: 12; } }
</style>
