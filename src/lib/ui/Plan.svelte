<!-- Claude's plan, to approve or to send back with changes. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { store } from '../store.svelte'
  import Markdown from './Markdown.svelte'
  let { text, auto = false, session }: { text: string; auto?: boolean; session: string } = $props()
  const key = $props.id()
  const id = untrack(() => store.get(session)?.ask?.request ?? key)
  untrack(() => { store.partial[id] ??= { picked: {}, other: {}, own: {}, change: '' } })
  const kept = untrack(() => store.partial[id]!)
  function back(e: SubmitEvent) {
    e.preventDefault()
    store.respond(session, { no: kept.change.trim() ? `The user wants changes to the plan before you start: ${kept.change.trim()}` : 'The user wants to keep planning. Ask what to change.' })
  }
</script>

<section class="ask" aria-label="Claude’s plan">
  <div class="plan scroll"><Markdown {text} /></div>
  <div class="acts">
    {#if auto}<button class="btn go" onclick={() => store.respond(session, { mode: 'auto' })}>Approve, in auto mode</button>{/if}
    <button class={['btn', { go: !auto }]} onclick={() => store.respond(session, { mode: 'acceptEdits' })}>Approve, accept edits</button>
    <button class="btn" onclick={() => store.respond(session, { mode: 'default' })}>Approve, ask me first</button>
  </div>
  <form onsubmit={back}><input class="field" id="{key}-change" aria-label="What to change in the plan" placeholder="Or say what to change" bind:value={kept.change} /><button class="btn">Keep planning</button></form>
</section>

<style>
  .ask { margin: 0 0 14px; padding: 14px 16px; border: 1.5px solid var(--wait); border-radius: var(--r); background: var(--panel); transition: box-shadow .9s; box-shadow: 0 0 0 0 transparent; @starting-style { box-shadow: 0 0 0 7px color-mix(in srgb, var(--wait) 45%, transparent); } }
  .plan { max-height: 56vh; margin-bottom: 12px; }
  .acts, form { display: flex; flex-wrap: wrap; gap: 8px; } form { margin-top: 10px; } .field { flex: 1 1 180px; min-width: 0; }
</style>
