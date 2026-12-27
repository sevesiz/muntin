<!-- Where a new session runs. The first message starts it there. -->
<script lang="ts">
  import { whatGoes } from '../cloud'
  import { lookAt } from '../cloud.svelte'
  import type { Session } from '../types'
  import Icon from './Icon.svelte'
  let { s }: { s: Session } = $props()
  const goes = $derived(s.where === 'cloud' ? lookAt(s.folder).then((c) => whatGoes(c, s.folder), () => whatGoes(null, s.folder)) : null)
</script>

<div class="runs" role="group" aria-label="Where it runs">
  <span>Runs on</span>
  <div class="seg slide">
    <button aria-pressed={s.where !== 'cloud'} onclick={() => (s.where = undefined)}>This computer</button>
    <button aria-pressed={s.where === 'cloud'} onclick={() => { s.where = 'cloud'; document.getElementById(`in-${s.id}`)?.focus() }}><Icon name="cloud" />Claude’s cloud</button>
  </div>
</div>
{#if goes}<p>It works on a copy, also while this computer is off. {#await goes}Looking at what would be sent.{:then text}{text}{/await}</p>{/if}

<style>
  .runs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 0 0 14px; font-size: 14.5px; } .runs > span { color: var(--dim); }
  .seg { display: inline-flex; gap: 4px; padding: 4px; border: 1px solid var(--line); border-radius: calc(var(--r) + 4px); --slide-r: var(--r); --slide: var(--soft); }
  button { display: flex; align-items: center; gap: 7px; padding: 5px 13px; border-radius: var(--r); color: var(--dim); } button[aria-pressed='true'] { color: var(--ink); }
  p { margin: 0 0 18px; color: var(--dim); font-size: .92em; overflow-wrap: anywhere; }
</style>
