<script lang="ts">
  import { store } from '../store.svelte'
</script>

{#if store.verify}
  {@const v = store.verify}
  <form class="verify scroll" aria-label="Verify in new session" onsubmit={(e) => { e.preventDefault(); store.startVerify() }}>
    <h2>Verify in new session</h2>
    <p class="note">The new session gets this text and access to the folder. It doesn’t see the conversation.</p>
    <label for="v-inst">Instruction</label>
    <textarea id="v-inst" rows="2" bind:value={v.instruction}></textarea>
    <label for="v-text">Excerpt</label>
    <textarea id="v-text" class="ex" rows="8" bind:value={v.excerpt}></textarea>
    <label class="chk"><input id="v-md" type="checkbox" bind:checked={v.claudeMd} /> Load CLAUDE.md</label>
    <label class="chk"><input id="v-mem" type="checkbox" bind:checked={v.memory} /> Load memory</label>
    <div class="acts">
      <button class="btn go" disabled={!v.excerpt.trim()}>Start verification</button>
      <button class="btn" type="button" onclick={() => (store.verify = null)}>Cancel</button>
    </div>
  </form>
{/if}

<style>
  .verify { display: flex; flex-direction: column; padding: 22px; background: var(--panel); color: var(--ink); height: 100%; }
  h2 { margin: 0; font-size: 19px; line-height: 1.3; }
  .note { margin: 6px 0 16px; color: var(--dim); font-size: 14px; }
  label { font-size: 14px; font-weight: 600; margin-bottom: 5px; }
  textarea { width: 100%; border: 1px solid var(--line); border-radius: var(--r); background: var(--bg-field, var(--soft)); padding: 9px 11px; margin-bottom: 14px; resize: vertical; line-height: 1.5; flex: none; }
  .chk { display: flex; align-items: center; gap: 9px; font-weight: 450; min-height: 28px; margin: 0; }
  .chk input { width: 16px; height: 16px; accent-color: var(--accent); }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
</style>
