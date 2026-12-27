<!-- /status, /hooks and /memory: what Claude Code says about a session. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { asking } from '../../ask'
  import { hooks, need, status, type View } from '../../claude'
  import { call } from '../../files.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id, view }: { id: string; view: View } = $props()
  const s = $derived(store.get(id)), kind = untrack(() => view)
  const about = { status: ['Status', ''], hooks: ['Hooks', 'Commands that Claude Code runs by itself. They are set in the settings files.'], memory: ['Memory', 'Files that Claude reads at the start of every session here. Choose one to open it.'] }[kind as 'status']
  let r = $state.raw<any>(null), files = $state.raw<{ path: string; kind: string; size: number }[]>([]), busy = $state('Asking Claude Code'), error = $state(''), untrusted = $state(false)
  $effect(() => { void untrack(async () => {
    try {
      if (kind === 'memory') files = await call('memory_files', { folder: s!.folder })
      else { const a = await asking(id, [kind === 'hooks' ? 'get_hooks_listing' : 'get_status']); r = need(a.answers[0]); untrusted = a.untrusted }
    } catch (e) { error = String(e) }
    busy = ''
  }) })
  const events = $derived(r && kind === 'hooks' ? hooks(r) : [])
  async function open(path: string) {
    const [found] = await call('find_files', { folder: s!.folder, names: [path], seen: [] }).catch(() => [])
    if (found?.length !== 1) { error = 'Muntin can’t open this file.'; return }
    store.menu = null; store.openFound(found[0]!)
  }
</script>

<Shell {id} title={about[0]!} about={about[1]} command="/{kind}" {busy} {error}>
  {#if untrusted}<p class="hint">You haven’t trusted this folder yet, so what it brings along isn’t shown.</p>{/if}
  {#if r && kind === 'status'}
    <div class="scroll">{#each status(r, { id, model: s?.model }) as g (g.title)}<h4>{g.title}</h4><dl>{#each g.rows as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>{/each}</div>
  {:else if r && kind === 'hooks'}
    <div class="list scroll">{#each events as e (e.event)}<h3>{e.event}<small>{e.about}</small></h3>{#each e.hooks as h}<div class="row"><div class="what"><code>{h.does}</code><small>{[h.matcher && `For ${h.matcher}`, h.from].filter(Boolean).join(' · ')}</small></div></div>{/each}{:else}<p class="none">No hooks are set. Muntin adds a few of its own to each session, to follow what it does.</p>{/each}</div>
  {:else if kind === 'memory'}
    <div class="list scroll">{#each files as f (f.path)}<button class="row all" onclick={() => open(f.path)}><span class="what"><code>{f.path}</code><small>{f.kind}, {f.size < 1024 ? `${f.size} bytes` : `${Math.round(f.size / 1024)} KB`}</small></span></button>{:else}{#if !error}<p class="none">There are none yet. Type /init to have Claude write a CLAUDE.md.</p>{/if}{/each}</div>
  {/if}
</Shell>

<style>
  h4 { margin: 0 0 6px; font-size: 13.5px; color: var(--dim); font-weight: 600; } dl + h4 { margin-top: 16px; } dl { display: grid; grid-template-columns: max-content 1fr; gap: 5px 18px; margin: 0; font-size: 14.5px; } dt { color: var(--dim); } dd { margin: 0; overflow-wrap: anywhere; user-select: text; }
  .all { width: 100%; } h3 small { margin-left: 8px; font-weight: 420; }
</style>
