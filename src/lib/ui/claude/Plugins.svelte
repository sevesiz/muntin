<!-- /plugin: what is installed, what can be added, and where it comes from. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { tell } from '../../ask'
  import { find, plugins, type Offer, type Plugin } from '../../claude'
  import { call } from '../../files.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  const folder = untrack(() => store.get(id)!.folder)
  let page = $state<'on' | 'add' | 'from'>('on'), list = $state.raw<Plugin[]>([]), offers = $state.raw<Offer[] | null>(null), places = $state.raw<{ name: string; source?: string; repo?: string; url?: string; path?: string }[]>([])
  let first = $state(true), working = $state(''), error = $state(''), note = $state(''), q = $state(''), source = $state(''), changed = $state(false), sure = $state('')
  const has = $derived(new Set(list.map((p) => p.id))), found = $derived(find(offers ?? [], q))
  const groups = $derived([['Yours', list.filter((p) => !p.builtin)], ['Built in', list.filter((p) => p.builtin)]] as const)
  const scopes: Record<string, string> = { user: 'All your folders', project: 'Shared with the project', local: 'This folder, only you' }
  const read = async () => { list = plugins(await call('claude_plugins', { folder, more: false })) }
  const more = async () => { const r = await call('claude_plugins', { folder, more: true }); offers = r.offers; places = r.places }
  async function act(what: string, go: () => Promise<unknown>) {
    working = what; error = ''; note = ''; sure = ''
    try { await go() } catch (e) { error = String(e) }
    working = ''; first = false
  }
  const change = (what: string, at: string, scope?: string, said = '') => act(at, async () => { await call('change_plugin', { folder, act: what, id: at, scope }); changed = true; note = said; await read() })
  const place = (what: string, at: string) => act(at, async () => { await call('change_plugin', { folder, act: what, id: at }); source = ''; await more() })
  function go(to: typeof page) { page = to; if (to !== 'on' && !offers && !working) void act('more', more) }
  const use = () => { if (tell(id, '/reload-plugins')) { changed = false; note = 'Loaded in this session.' } else note = 'This session loads them when it starts again.' }
  $effect(() => { void untrack(() => act('read', read)) })
</script>

<Shell {id} title="Plugins" command="/plugin" wide {error} {note} busy={first ? 'Reading the plugins' : ''}>
  <div class="pick2" role="group" aria-label="Page">{#each [['on', 'Installed'], ['add', 'Add'], ['from', 'Marketplaces']] as const as [k, l] (k)}<button aria-pressed={page === k} onclick={() => go(k)}>{l}</button>{/each}</div>
  {#if page === 'on'}
    <div class="list scroll">{#each groups as [name, all] (name)}{#if all.length || name === 'Yours'}<h3>{name}</h3>{/if}
      {#each all as p (p.id + p.scope)}<div class="row"><div class="what"><b>{p.name}</b><small>{[p.does, p.version, p.builtin ? '' : p.market, p.builtin ? '' : (scopes[p.scope] ?? p.scope)].filter(Boolean).join(' · ')}</small></div>
        {#if !p.builtin}<button class="btn" disabled={!!working} onclick={() => change('update', p.id, p.scope, 'It is up to date.')}>Update</button><button class="btn" disabled={!!working} onclick={() => (sure === p.id ? change('uninstall', p.id, p.scope) : (sure = p.id))}>{sure === p.id ? 'Really remove' : 'Remove'}</button>{/if}
        <input type="checkbox" checked={p.on} disabled={!!working} aria-label="{p.name} is on" onchange={() => change(p.on ? 'disable' : 'enable', p.id, p.scope)} /></div>
      {:else}{#if name === 'Yours'}<p class="none">None yet.</p>{/if}{/each}{/each}</div>
  {:else if working === 'more'}<p class="hint" role="status">Reading what the marketplaces offer…</p>
  {:else if page === 'add'}
    <input class="field" id="plugin-q" aria-label="Search plugins" placeholder="Search {offers?.length ?? 0} plugins" bind:value={q} />
    <p class="hint">A plugin can run programs on this computer. Add only those you trust.</p>
    <div class="list scroll">{#each found as o (o.id)}<div class="row"><div class="what"><b>{o.name}</b><small class="cut" title={o.does}>{o.does}</small><small>{o.from}</small></div><button class="btn" disabled={!!working || has.has(o.id)} onclick={() => change('install', o.id, 'user', `${o.name} is installed.`)}>{has.has(o.id) ? 'Installed' : working === o.id ? 'Installing…' : 'Install'}</button></div>{:else}<p class="none">No plugin matches.</p>{/each}</div>
  {:else}
    <form onsubmit={(e) => { e.preventDefault(); if (source.trim()) void place('add-place', source.trim()) }}><input class="field" id="plugin-from" aria-label="Marketplace" placeholder="owner/repo, a Git address or a folder" bind:value={source} /><button class="btn go" disabled={!source.trim() || !!working}>{working && working === source.trim() ? 'Adding…' : 'Add'}</button></form>
    <div class="list scroll">{#each places as p (p.name)}<div class="row"><div class="what"><b>{p.name}</b><small>{p.repo ?? p.url ?? p.path ?? p.source}</small></div><button class="btn" disabled={!!working} onclick={() => place('update-place', p.name)}>{working === p.name ? '…' : 'Update'}</button><button class="btn" disabled={!!working} onclick={() => (sure === p.name ? place('remove-place', p.name) : (sure = p.name))}>{sure === p.name ? 'Really remove' : 'Remove'}</button></div>{:else}<p class="none">None yet.</p>{/each}</div>
  {/if}
  {#snippet acts()}{#if changed}<button class="btn go" disabled={!!working} onclick={use}>Use in this session</button>{/if}{/snippet}
</Shell>

<style> form { display: flex; gap: 8px; } form .field { flex: 1; } .cut { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; } </style>
