<!-- Below a session of the user's own in the cloud: what can be done with it from here, and the box to write to it. -->
<script lang="ts">
  import { bringing } from '../cloud'
  import { lookAt } from '../cloud.svelte'
  import { opener } from '../opener'
  import { store } from '../store.svelte'
  import { nameOf, type Session } from '../types'
  import Composer from './Composer.svelte'
  let { s, autofocus = false }: { s: Session; autofocus?: boolean } = $props()
  let plan = $state.raw<null | ReturnType<typeof bringing>>(null), looking = $state(false)
  async function look() {
    looking = true
    const others = store.sessions.filter((x) => x.id !== s.id && x.folder.toLowerCase() === s.folder.toLowerCase() && store.busy(x)).map((x) => x.title)
    plan = bringing(await lookAt(s.folder).catch(() => null), s.folder, others)
    looking = false
  }
</script>

{#if plan}
  <div class="plan" role="group" aria-label="Bring it to this computer">
    <b>Bring it to this computer?</b><p>{plan.text}</p>{#if plan.first}<p class="first" role="alert">{plan.first}</p>{/if}
    <div>{#if plan.first}<button class="btn go" disabled={looking} onclick={look}>Look again</button>{:else}<button class="btn go" onclick={() => { plan = null; store.driver?.bring(s.id) }}>Bring it here</button>{/if}<button class="btn" onclick={() => (plan = null)}>Cancel</button></div>
  </div>
{:else}
  <div class="says"><span>Your session in Claude’s cloud. Muntin can’t show what {nameOf(s)} answers there. Open it to read along.</span><div><button class="btn" onclick={() => opener.link(s.cloud!.url)}>Open on claude.ai</button><button class="btn" disabled={looking} onclick={look}>Bring to this computer</button></div></div>
{/if}
<Composer session={s.id} {autofocus} />

<style>
  .says, .plan { margin-bottom: 8px; padding: 10px 14px; border-radius: calc(var(--r) + 4px); font-size: 14px; }
  .says { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; background: var(--soft); color: var(--dim); } .says span { flex: 1 1 240px; }
  .plan { display: grid; gap: 6px; border: 1.5px solid var(--line); background: var(--panel); } p { margin: 0; color: var(--dim); overflow-wrap: anywhere; } .first { color: var(--ink); font-weight: 550; }
  div div { display: flex; flex-wrap: wrap; gap: 8px; } .plan div { margin-top: 4px; }
</style>
