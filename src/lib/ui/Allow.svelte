<!-- The buttons of a permission request, where the conversation isn't on screen. All of what is asked can be read. -->
<script lang="ts">
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  let { s, bare = false }: { s: Session; bare?: boolean } = $props()
  const block = $derived(s.ask?.blocks.find((b) => b.t === 'ask'))
  const diff = $derived(s.ask?.blocks.find((b) => b.t === 'diff'))
  const n = (k: string) => (diff?.t === 'diff' ? diff.lines.filter((l) => l[0] === k).length : 0)
</script>

{#if block?.t === 'ask'}
  <div class={['allow', { bare }]} role="group" aria-label="Permission request">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre class="scroll" tabindex="0">{block.command}{#if diff}  <i class="add">+{n('+')}</i> <i class="del">−{n('-')}</i>{/if}</pre>
    <div><button class="btn go" onclick={() => store.answer(s.id, block, 'once')}>Allow once</button><button class="btn" onclick={() => store.answer(s.id, block, 'denied')}>Deny</button></div>
  </div>
{/if}

<style>
  .allow { flex: none; display: grid; gap: 7px; margin: 0 10px 10px; padding: 9px 10px; border: 1.5px solid var(--wait); border-radius: var(--r); background: var(--panel); } .bare { margin: 0 8px 7px 34px; padding: 0; border: 0; }
  pre { margin: 0; max-height: 84px; overflow: auto; font: 12.5px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
  div > div { display: flex; flex-wrap: wrap; gap: 6px; } .btn { min-height: 28px; padding: 0 11px; font-size: 13.5px; }
  i { font-style: normal; } .add { color: var(--add); } .del { color: var(--del); }
</style>
