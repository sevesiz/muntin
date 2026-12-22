<script lang="ts">
  import { prefs, hoverDefaults } from '../settings.svelte'
  import HoverDemo from './HoverDemo.svelte'
  const s = (ms: number) => `${(ms / 1000).toFixed(2).replace(/0$/, '')} s`
  const off = $derived(prefs.hover === 'off')
</script>

<HoverDemo />
<div class="row"><label for="set-hover">Enlarge on hover<small>Clicking the enlarge button always works.</small></label><select id="set-hover" bind:value={prefs.hover}><option value="small">With three or more, or when small</option><option value="always">All panes</option><option value="off">Off</option></select></div>
<div class="row"><label for="set-zone">Where the pointer rests</label><select id="set-zone" disabled={off} bind:value={prefs.hoverZone}><option value="middle">The middle of a pane</option><option value="bar">Its title bar</option><option value="pane">Anywhere in it</option></select></div>
{#if prefs.hoverZone === 'middle'}<div class="row"><label for="set-size">Size of that area</label><span><input id="set-size" type="range" min="20" max="100" step="5" disabled={off} bind:value={prefs.hoverSize} /><output>{prefs.hoverSize}%</output></span></div>{/if}
<div class="row"><label for="set-delay">Opens after</label><span><input id="set-delay" type="range" min="50" max="2000" step="50" disabled={off} bind:value={prefs.hoverDelay} /><output>{s(prefs.hoverDelay)}</output></span></div>
<div class="row"><label for="set-stay">Closes by itself<small>Esc or a click beside it always closes it.</small></label><input id="set-stay" type="checkbox" checked={prefs.leaveDelay >= 0} onchange={(e) => (prefs.leaveDelay = e.currentTarget.checked ? hoverDefaults.leaveDelay : -1)} /></div>
{#if prefs.leaveDelay >= 0}
  <div class="row"><label for="set-leave">Closes after<small>How long the pointer is outside.</small></label><span><input id="set-leave" type="range" min="0" max="2000" step="20" bind:value={prefs.leaveDelay} /><output>{prefs.leaveDelay ? s(prefs.leaveDelay) : 'At once'}</output></span></div>
  <div class="row"><label for="set-margin">Room around it<small>The pointer may leave this far without closing it.</small></label><span><input id="set-margin" type="range" min="0" max="160" step="10" bind:value={prefs.leaveMargin} /><output>{prefs.leaveMargin} px</output></span></div>
{/if}
<div class="row"><label for="set-tabs">Tabs at the top<small>Each tab has its own layout.</small></label><select id="set-tabs" bind:value={prefs.tabBar}><option value="hover">When the pointer is near</option><option value="always">Always</option></select></div>
<div class="row"><label for="set-look">Preview a tab on hover<small>Shows what its sessions are doing before you switch.</small></label><input id="set-look" type="checkbox" bind:checked={prefs.tabLook} /></div>
<button class="reset" onclick={() => Object.assign(prefs, hoverDefaults)}>Use the defaults</button>

<style>
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 11px 0; border-bottom: 1px solid var(--line); }
  .row > span { display: flex; align-items: center; gap: 12px; flex: none; }
  label { font-weight: 600; } small { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 44ch; }
  input { accent-color: var(--accent); } input[type='range'] { width: 170px; } input[type='checkbox'] { width: 18px; height: 18px; }
  output { width: 54px; text-align: right; font-variant-numeric: tabular-nums; font-size: 14px; color: var(--dim); }
  .reset { margin-top: 14px; font-size: 13.5px; color: var(--dim); } .reset:hover { color: var(--ink); text-decoration: underline; }
</style>
