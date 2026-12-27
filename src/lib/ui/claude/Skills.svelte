<!-- /skills: use one, or turn it on or off. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { asking } from '../../ask'
  import { need, short, skills, type Skill } from '../../claude'
  import { call } from '../../files.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  const folder = untrack(() => store.get(id)!.folder), key = (name: string) => `skillOverrides.${name}`
  let list = $state.raw<Skill[]>([]), busy = $state('Reading the skills'), error = $state(''), q = $state(''), untrusted = $state(false)
  const hits = $derived(list.filter((x) => `${x.name} ${x.does}`.toLowerCase().includes(q.trim().toLowerCase()))), groups = $derived([...new Set(hits.map((x) => x.from))].map((g) => [g, hits.filter((x) => x.from === g)] as const))
  async function load() {
    try {
      const [r, files] = await Promise.all([asking(id, ['get_context_usage', 'initialize']), call('read_config', { folder })])
      const off = [files.user, files.shared, files.folder].map((f) => Object.fromEntries(Object.entries(f).flatMap(([k, v]) => (k.startsWith('skillOverrides.') ? [[k.slice(15), v]] : []))))
      list = skills(need(r.answers[0]), need(r.answers[1]), off); untrusted = r.untrusted
    } catch (e) { error = String(e) }
    busy = ''
  }
  async function turn(x: Skill) {
    error = ''
    try {
      await call('write_config', { folder, key: key(x.name), value: x.on ? 'off' : null })
      // Your own file, or the project's, may turn it off as well.
      if (!x.on) { const f = await call('read_config', { folder }); if ([f.user, f.shared].some((c) => (c[key(x.name)] ?? 'on') !== 'on')) await call('write_config', { folder, key: key(x.name), value: 'on' }) }
    } catch (e) { error = String(e) }
    await load()
  }
  function use(x: Skill) {
    store.drafts[id] = `/${x.name} ${store.drafts[id] ?? ''}`
    store.menu = null
    setTimeout(() => document.getElementById(`in-${id}`)?.focus())
  }
  $effect(() => { void untrack(load) })
</script>

<Shell {id} title="Skills" about="Choose one to put it in your message. The switch is for this folder, only for you." command="/skills" {busy} {error}>
  {#if untrusted}<p class="hint">You haven’t trusted this folder yet, so its own skills aren’t shown.</p>{/if}
  {#if list.length > 8}<input class="field" id="skill-q" aria-label="Search skills" placeholder="Search {list.length} skills" bind:value={q} />{/if}
  <div class="list scroll">{#each groups as [name, all] (name)}<h3>{name}</h3>
    {#each all as x (x.name)}<div class="row"><button class="what" disabled={!x.on} title={x.does} onclick={() => use(x)}><b>{x.name}</b><small class="cut">{x.does}</small></button>{#if x.tokens}<small title="What it takes of the context in every message">{short(x.tokens)}</small>{/if}{#if x.fixed}<small>By its plugin</small>{:else}<input type="checkbox" checked={x.on} aria-label="{x.name} is on" onchange={() => turn(x)} />{/if}</div>{/each}
  {:else}{#if !error}<p class="none">{q ? 'No skill matches.' : 'There are no skills here.'}</p>{/if}{/each}</div>
</Shell>

<style> .cut { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } button:disabled { opacity: .55; cursor: default; } </style>
