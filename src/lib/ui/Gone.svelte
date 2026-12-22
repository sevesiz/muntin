<!-- For a session whose folder was renamed, moved or deleted. -->
<script lang="ts">
  import { findMoved, moveFolder, type Moved } from '../folders.svelte'
  import { store } from '../store.svelte'
  import type { Session } from '../types'
  let { s }: { s: Session } = $props()
  let found = $state.raw<Moved[] | null>(null), error = $state('')
  const n = $derived(store.sessions.filter((x) => x.gone && x.folder === s.folder).length)
  $effect(() => { void s.folder; void s.loaded; let on = true; findMoved(s).then((f) => { if (on) found = f }, () => { if (on) found = [] }); return () => { on = false } })
  async function use(to: string | null | undefined) { if (!to) return; error = ''; try { await moveFolder(s.folder, to) } catch (e) { error = String(e) } }
</script>

<section>
  <p><b>{s.folder}</b> no longer exists. Say where it is now to go on with {n > 1 ? `its ${n} sessions` : 'this session'}.{#if error} <span role="alert">{error}</span>{/if}</p>
  {#each found ?? [] as f (f.folder)}<button class="btn" onclick={() => use(f.folder)}>Use {f.folder}{#if f.found}<small>{f.found === 1 ? 'holds a file' : `holds ${f.found} files`} from here</small>{/if}</button>{/each}
  {#if store.driver}<button class="btn" onclick={async () => use(await store.driver?.pickFolder(`Where is ${s.folder} now?`))}>Choose the folder</button>{/if}
</section>

<style>
  section { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; padding: 11px 14px; border: 1px solid var(--wait); border-radius: calc(var(--r) + 4px); font-size: 14px; } p { flex: 1 1 100%; margin: 0; overflow-wrap: anywhere; } [role=alert] { color: var(--del); }
  .btn { height: auto; min-height: 30px; padding: 5px 11px; text-align: left; overflow-wrap: anywhere; font-size: 13.5px; } small { margin-left: 8px; color: var(--dim); }
</style>
