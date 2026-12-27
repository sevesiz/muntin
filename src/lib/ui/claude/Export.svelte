<!-- /export: saves the conversation as a text file. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  const s = $derived(store.get(id)), busy = $derived(s?.status !== 'idle' || s?.run === 'elsewhere')
  let name = $state(untrack(() => `${(store.get(id)!.title || 'conversation').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 50).toLowerCase() || 'conversation'}.txt`))
  const good = $derived(!!name.trim() && !/[\p{Cc}<>"|?*]/u.test(name))
  function save(e: SubmitEvent) { e.preventDefault(); if (!good || busy) return; store.menu = null; store.driver?.command(id, `/export ${name.trim()}`) }
  const focus = (el: HTMLInputElement) => { setTimeout(() => { el.focus(); el.select() }) }
</script>

<Shell {id} title="Export the conversation" about="Saves it as text in the session’s folder." command="/export" error={busy ? 'This is available when the reply has finished.' : ''}>
  <form onsubmit={save}><input class="field" id="export-name" aria-label="File name" bind:value={name} {@attach focus} /><button class="btn go" disabled={!good || busy}>Save</button></form>
</Shell>

<style> form { display: flex; gap: 8px; } .field { flex: 1; } </style>
