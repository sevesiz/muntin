<script lang="ts">
  import Mark from '../lib/ui/Mark.svelte'
  import { link } from './link.svelte'
  const kind = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad|Tablet/.test(navigator.userAgent) ? 'Tablet' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Phone'
  let name = $state(kind), problem = $state(''), busy = $state(false)
  async function add(e: SubmitEvent) {
    e.preventDefault(); busy = true; problem = ''
    try { if (!(await link.pair(name))) problem = 'This code no longer works. Make a new one on the computer, and scan it.' } catch (x) { problem = String(x) }
    busy = false
  }
</script>

<main>
  <Mark size={48} />
  {#if link.code}
    <h1>Connect to your computer</h1>
    <p>This phone will see your sessions, and the files that they name. Whether it can also reply is up to a setting on the computer.</p>
    <p class="dim">The conversations stay on the computer. You can remove this phone there at any time.</p>
    <form onsubmit={add}><label for="name">Name of this phone</label><input id="name" class="field" maxlength="40" bind:value={name} />{#if problem}<p class="bad" role="alert">{problem}</p>{/if}<button class="btn go" disabled={busy}>Connect</button></form>
  {:else}
    <h1>This phone isn’t connected</h1>
    {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
    <p>On the computer, open Settings > Phone in Muntin, choose <b>Add a phone</b>, and scan the code with this phone’s camera.</p>
  {/if}
</main>

<style>
  main { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 14px; padding: 44px 24px 28px; } h1 { margin: 8px 0 0; font-size: 26px; line-height: 1.15; } p { margin: 0; } .dim { color: var(--dim); } .bad { color: var(--del); }
  form { display: grid; gap: 10px; margin-top: 10px; } label { font-weight: 600; } .field { height: 48px; font-size: 16px; border-radius: 12px; } .btn { min-height: 50px; margin-top: 14px; border-radius: 10px; font-size: 16px; }
</style>
