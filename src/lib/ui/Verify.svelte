<script lang="ts">
  import { store } from '../store.svelte'
</script>

{#if store.verify}
  {@const v = store.verify}
  <form class="verify scroll" aria-label="Verify in new session" onsubmit={(e) => { e.preventDefault(); store.startVerify() }}>
    <h2>Verify in new session</h2>
    <p class="note">The new session gets this text and access to the folder. It doesn’t see the conversation.</p>
    {#if store.codex.on}<div class="who" role="group" aria-label="Checked by"><span>Checked by</span><div class="seg slide">{#each [['claude', 'Claude Code'], ['codex', 'Codex']] as const as [k, name] (k)}<button type="button" aria-pressed={v.agent === k} onclick={() => (v.agent = k)}>{name}</button>{/each}</div></div>{/if}
    <label for="v-inst">Instruction</label>
    <textarea id="v-inst" rows="2" bind:value={v.instruction}></textarea>
    <label for="v-text">Excerpt</label>
    <textarea id="v-text" class="ex" rows="8" bind:value={v.excerpt}></textarea>
    <label class="chk"><input id="v-md" type="checkbox" bind:checked={v.claudeMd} /> Load {v.agent === 'codex' ? 'the project’s AGENTS.md' : 'CLAUDE.md'}</label>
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
  .who { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 14px; font-size: 14px; font-weight: 600; } .seg { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: calc(var(--r) + 3px); --slide-r: var(--r); --slide: var(--accent); } .seg button { padding: 4px 11px; border-radius: var(--r); font-weight: 500; color: var(--dim); } .seg [aria-pressed='true'] { color: var(--accent-ink); }
  .chk { display: flex; align-items: center; gap: 9px; font-weight: 450; min-height: 28px; margin: 0; }
  .chk input { width: 16px; height: 16px; accent-color: var(--accent); }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
</style>
