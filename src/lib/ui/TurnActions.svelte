<script lang="ts">
  import { store } from '../store.svelte'
  import { turnText, type Turn } from '../types'
  let { turn, session }: { turn: Turn; session: string } = $props()
  let copied = $state(false)
  const from = $derived(store.get(session)?.source)
  async function copy() {
    await navigator.clipboard.writeText(turnText(turn))
    copied = true
    setTimeout(() => (copied = false), 1200)
  }
</script>

<div class="acts">
  <button onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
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
