<!-- Whether Claude may start sessions in Anthropic's cloud, and where it needn't ask. -->
<script lang="ts">
  import { prefs } from '../settings.svelte'
</script>

<label class="row chk"><span><span>Let Claude start cloud sessions<small>For long tests and builds. They work on a copy of the repository in Anthropic’s cloud, count toward your Claude limits, and appear beside the session that started them. Muntin shows what would be sent and asks first.</small></span></span><input id="set-cloud" type="checkbox" bind:checked={prefs.cloud} /></label>
{#if prefs.cloud}
  <div class="row"><label for="set-cloud-most">At the same time<small>More of them use up your limits sooner.</small></label><select id="set-cloud-most" bind:value={prefs.cloudMost}>{#each [1, 2, 3, 5] as n}<option value={n}>{n}</option>{/each}</select></div>
  {#each prefs.cloudFolders as f (f)}
    <div class="row"><span class="folder">{f}<small>Claude starts cloud sessions here without asking.</small></span><button class="btn" aria-label="Ask again in {f}" onclick={() => (prefs.cloudFolders = prefs.cloudFolders.filter((x) => x !== f))}>Ask again</button></div>
  {:else}<p>Muntin asks in every folder. Choose “Always allow” in a question to change that for its folder.</p>{/each}
{/if}
{#if !prefs.tools}<p>This needs “Let Claude use this window” in Settings &gt; Sessions.</p>{/if}

<style>
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); font-weight: 500; } .chk { cursor: pointer; } .chk input { width: 18px; height: 18px; flex: none; accent-color: var(--accent); }
  small, p { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 52ch; } p { margin: 14px 0 0; }
  select { flex: none; } .btn { flex: none; } .folder { min-width: 0; overflow-wrap: anywhere; }
</style>
