<script lang="ts">
  import { source, type Session } from '../types'
  import { store } from '../store.svelte'
  let { s, card = false }: { s: Session; card?: boolean } = $props()
</script>

{#if store.driver}
  {#await import('./Terminal.svelte') then T}<T.default {s} {card} />{/await}
{:else}
<pre class="scroll">{#each s.turns as t}{t.role === 'user' ? '> ' : '● '}{t.blocks.map(source).join('\n\n  ')}{'\n\n'}{/each}&gt; <i></i></pre>
{/if}

<style>
  pre { flex: 1; margin: 0; padding: 18px 20px; background: #101112; color: #dcdcda; font: 13.5px/1.55 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
  i { display: inline-block; width: 8px; height: 16px; background: #dcdcda; vertical-align: -3px; }
</style>
