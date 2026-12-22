<!-- A small picture of another tab: its layout, and what each session in it is doing. -->
<script lang="ts">
  import { gist } from '../activity'
  import { place } from '../layout'
  import { pop } from '../motion'
  import { store, type WorkTab } from '../store.svelte'
  import Doing from './Doing.svelte'
  import Status from './Status.svelte'
  let { tab, x, y, onpick }: { tab: WorkTab; x: number; y: number; onpick: (slot: number) => void } = $props()
  const v = $derived(store.view(tab)), panes = $derived(place(v.tree).panes)
  const W = 520, H = $derived(Math.round(Math.min(360, Math.max(230, (W * store.area.h) / Math.max(store.area.w, 1)))))
  const left = $derived(Math.min(Math.max(x, W / 2 + 10), innerWidth - W / 2 - 10))
</script>

<div class="look" style:left="{left}px" style:top="{y}px" style:width="{W}px" in:pop={{ y: -6, duration: 130 }} out:pop={{ y: -4, duration: 90 }} role="group" aria-label="What is in {store.tabTitle(tab)}">
  <div class="map" style:height="{H}px">
    {#each panes as r (r.slot)}
      {const cell = $derived(v.cells[r.slot])}
      {const s = $derived(cell?.kind === 'session' ? store.get(cell.id) : undefined)}
      {const tall = $derived(r.h * H > 130)}
      <button style:left="{r.x * 100}%" style:top="{r.y * 100}%" style:width="{r.w * 100}%" style:height="{r.h * 100}%" onclick={() => onpick(r.slot)}>
        <span class="in"><span class="t"><b>{store.title(cell ?? null) || 'Empty'}</b>{#if s}<Status {s} />{/if}</span>
        {#if s}{#if s.status === 'running' && !s.blocked}<Doing {s} lines={tall ? 3 : 1} clamp={tall ? 3 : 1} />{:else}<span class="g" style:-webkit-line-clamp={tall ? 7 : 3}>{s.blocked ?? (gist(s) || (s.path && !s.loaded ? 'Reading the conversation' : 'No messages yet'))}</span>{/if}{/if}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .look { position: absolute; translate: -50% 0; padding-top: 6px; z-index: 1; }
  .map { position: relative; overflow: hidden; border: 1px solid var(--line); border-radius: 12px; background: var(--line); box-shadow: 0 18px 44px rgb(0 0 0 / .28); }
  button { position: absolute; padding: .5px; text-align: left; transition: left .16s, top .16s, width .16s, height .16s; }
  .in { display: flex; flex-direction: column; gap: 5px; height: 100%; padding: 9px 11px; background: var(--bg); overflow: hidden; font-size: 13px; line-height: 1.45; transition: background .12s; } button:hover .in { background: var(--panel); }
  .t { display: flex; align-items: center; gap: 8px; flex: none; font-size: 13px; } .t b { flex: 1; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .g { color: var(--dim); display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; } .in :global(.doing) { font-size: 13px; }
</style>
