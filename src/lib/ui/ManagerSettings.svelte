<script lang="ts">
  import { newManager, openManager, setManager } from '../manager.svelte'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  const m = $derived(store.get(prefs.manager))
  const leave = () => (store.settings = null)
</script>

<p class="top">The manager is a session that you talk to about all the others. It passes your words on, starts sessions, and tells you what came of them. It can’t edit files or run commands, and it can’t answer permission requests for you.</p>
<div class="row"><span>{m ? m.title : 'No manager yet'}<small>{m ? m.folder : 'Start one here, with Ctrl M, or from any session’s menu.'}</small></span>
  <span class="acts">{#if m}<button class="btn" onclick={() => { leave(); openManager() }}>Open</button><button class="btn" onclick={() => { leave(); void newManager() }}>Replace with a fresh one</button><button class="btn" onclick={() => setManager('')}>Remove the role</button>{:else}<button class="btn go" onclick={() => { leave(); void newManager() }}>Start a manager</button>{/if}</span></div>
<label class="row"><span>Report back<small>When a session finishes or needs you, the manager is told and sums it up. Each report uses a little of your limit.</small></span><input id="set-reports" type="checkbox" bind:checked={prefs.managerReports} /></label>
<label class="note" for="set-manager">Your own instructions<small>Such as which folder is which project, or how you want summaries. They apply when the manager starts next.</small></label>
<textarea class="field" id="set-manager" rows="7" maxlength="6000" bind:value={prefs.managerNotes}></textarea>

<style>
  p { font-size: 14px; color: var(--dim); } .top { margin: 4px 40px 4px 0; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); font-weight: 600; } label.row { cursor: pointer; }
  small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 48ch; overflow-wrap: anywhere; } .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
  input { width: 18px; height: 18px; accent-color: var(--accent); flex: none; } .note { display: block; margin: 14px 0 8px; font-weight: 600; } textarea { width: 100%; padding: 8px 10px; line-height: 1.5; resize: vertical; }
</style>
