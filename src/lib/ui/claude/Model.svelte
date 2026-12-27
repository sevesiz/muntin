<!-- /model and /effort: what this session runs on. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { ask } from '../../ask'
  import { models, type Model } from '../../claude'
  import { prefs } from '../../settings.svelte'
  import { store } from '../../store.svelte'
  import Shell from './Shell.svelte'
  const { id }: { id: string } = $props()
  let list = $state.raw<Model[]>([]), busy = $state('Reading the models'), error = $state('')
  const s = $derived(store.get(id)), own = $derived(prefs.options[id] ?? {}), model = $derived(own.model ?? ''), effort = $derived(own.effort ?? '')
  const efforts = $derived(list.find((m) => m.value === model)?.efforts ?? [])
  const names: Record<string, string> = { xhigh: 'Extra high' }, name = (e: string) => names[e] ?? e[0]!.toUpperCase() + e.slice(1)
  $effect(() => { void untrack(async () => { try { list = models((await ask(id, ['initialize']))[0]) } catch (e) { error = String(e) } busy = '' }) })
</script>

<Shell {id} title="Model and effort" about="Only for this session, from your next message. Settings has the default for new sessions." command="/model" {busy} {error} note={s?.restart ? 'Applies when the current work finishes.' : s?.model ? `Now using ${s.model}${s.effort ? `, ${s.effort} effort` : ''}.` : ''}>
  {#if list.length}
    <div class="list scroll" role="radiogroup" aria-label="Model">{#each list as m (m.value)}<button class={['row', 'one', { on: m.value === model }]} role="radio" aria-checked={m.value === model} onclick={() => store.setOptions(id, { model: m.value })}><i></i><span class="what"><b>{m.name}</b><small>{m.does}</small></span></button>{/each}</div>
    {#if efforts.length}<div class="pick2" role="group" aria-label="Effort">{#each ['', ...efforts] as e (e)}<button aria-pressed={e === effort} onclick={() => store.setOptions(id, { effort: e })}>{e ? name(e) : 'Default'}</button>{/each}</div>{/if}
  {/if}
</Shell>

<style>
  .one { width: 100%; } i { flex: none; width: 14px; height: 14px; margin-top: 5px; border: 1.5px solid var(--dim); border-radius: 50%; } .on i { border: 4.5px solid var(--accent); }
</style>
