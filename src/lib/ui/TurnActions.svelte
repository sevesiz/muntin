<script lang="ts">
  import { copy } from '../copy'
  import { store } from '../store.svelte'
  import { turnText, type Turn } from '../types'
  let { turn, session }: { turn: Turn; session: string } = $props()
  const from = $derived(store.get(session)?.source)
</script>

<div class="acts">
  <button onclick={() => copy(turnText(turn))}>Copy</button>
  {#if from}
    <button class="back" onclick={() => store.sendBack(session, turnText(turn))}>Send back to “{store.get(from)?.title}”</button>
  {:else}
    <button onclick={() => store.draftVerify(session, turnText(turn))}>Verify in new session</button>
  {/if}
</div>

<style>
  .acts { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 13.5px; color: var(--dim); }
  button { min-height: 28px; text-align: left; }
  button:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
  .back { color: var(--ink); font-weight: 600; }
</style>
