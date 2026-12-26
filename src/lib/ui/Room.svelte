<!-- The manager's chat beside the panes. Its conversation is drawn as one, and fits a narrow column. -->
<script lang="ts">
  import { newManager } from '../manager.svelte'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import SessionView from './SessionView.svelte'
  const s = $derived(store.get(prefs.manager))
  const large = () => s && store.openPeek({ kind: 'session', id: s.id }, true)
  /** A terminal needs more room than there is here. One that was opened large for a question closes with it. */
  let raised = false
  $effect(() => {
    if (!s) return
    if (store.raw[s.id]) raised ||= store.peek?.cell.kind === 'session' && store.peek.cell.id === s.id
    else if (raised) { raised = false; if (store.peek?.cell.kind === 'session' && store.peek.cell.id === s.id) { store.closePeek(); store.focusRoom() } }
  })
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="room" oncontextmenu={(e) => { if (s) store.openPanel(e, s.id) }}>
  {#if !s}
    <div class="say"><p>One conversation for all your sessions. The manager tells you what finished or needs you, and passes your words on.</p><button class="btn go" onclick={() => newManager()}>Start a manager</button></div>
  {:else if store.placed(s.id)}
    <div class="say"><p>The manager is open {store.peek ? 'in front' : 'in a pane'}.</p><button class="btn" onclick={() => store.openRoom()}>Bring it here</button></div>
  {:else if store.raw[s.id]}
    <div class="say"><p>{s.blocked ?? 'Its terminal is open.'}</p><button class="btn go" onclick={large}>Open the terminal</button>{#if !s.blocked}<button class="btn" onclick={() => store.toggleTerminal(s.id)}>Back to the chat</button>{/if}</div>
  {:else}
    {#key s.id}<SessionView {s} room dense autofocus={store.toRoom} />{/key}
  {/if}
</div>

<style>
  .room { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .say { display: grid; justify-items: start; gap: 10px; padding: 8px 16px; font-size: 14px; line-height: 1.5; } p { margin: 0; color: var(--dim); overflow-wrap: anywhere; }
</style>
