<script lang="ts">
  import { keys } from '../system'
  import { newManager, openManager, setManager } from '../manager.svelte'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import News from './News.svelte'
  const m = $derived(store.get(prefs.manager))
  const leave = () => (store.settings = null)
</script>

<p class="top">The manager is a session that you talk to about all the others. It tells you what finished or needs you, passes your words on, and starts sessions. It can’t edit files or run commands, and it can’t answer permission requests for you.</p>
<div class="row"><span>{m ? m.title : 'No manager yet'}<small>{m ? m.folder : `Start one here, with ${keys('Ctrl M')}, or from any session’s menu.`}</small></span>
  <span class="acts">{#if m}<button class="btn" onclick={() => { leave(); openManager() }}>Open</button><button class="btn" onclick={() => { leave(); void newManager() }}>Replace with a fresh one</button><button class="btn" onclick={() => setManager('')}>Remove the role</button>{:else}<button class="btn go" onclick={() => { leave(); void newManager() }}>Start a manager</button>{/if}</span></div>
<label class="row" for="set-reports"><span>Tells you about<small>When a session finishes, gets stuck or needs you, the manager says so in its conversation. Each time uses a little of your limit. Important is what needs you, stopped without an answer, or was passed on by the manager.</small></span><select id="set-reports" bind:value={prefs.managerReports}><option value="all">Every session</option><option value="important">Only what’s important</option><option value="given">Only work it passed on</option><option value="off">Nothing by itself</option></select></label>
<News />
<label class="note" for="set-manager">Your own instructions<small>Such as which folder is which project, or how you want summaries. They apply when the manager starts next.</small></label>
<textarea class="field" id="set-manager" rows="7" maxlength="6000" bind:value={prefs.managerNotes}></textarea>

<style>
  p { font-size: 14px; color: var(--dim); } .top { margin: 4px 40px 4px 0; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); font-weight: 600; } label.row { cursor: pointer; }
  small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 48ch; overflow-wrap: anywhere; } .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
  select { flex: none; } .note { display: block; margin: 14px 0 8px; font-weight: 600; } textarea { width: 100%; padding: 8px 10px; line-height: 1.5; resize: vertical; }
</style>
