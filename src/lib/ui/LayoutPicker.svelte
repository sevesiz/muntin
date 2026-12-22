<script lang="ts">
  import { place, type Tree } from '../layout'
  import { prefs, savePrefs } from '../settings.svelte'
  import { layouts, store, type LayoutName } from '../store.svelte'
  import { pop } from '../motion'
  import Icon from './Icon.svelte'
  let open = $state(false), name = $state('')
  let root = $state<HTMLElement>()
  function save(e: SubmitEvent) { e.preventDefault(); if (name.trim()) { store.saveWorkspace(name.trim()); name = '' } }
</script>

<svelte:window onpointerdown={(e) => { if (!root?.contains(e.target as Node)) open = false }} onkeydown={(e) => e.key === 'Escape' && (open = false)} />

{#snippet pic(tree: Tree)}
  <span class="pic">{#each place(tree).panes as r}<i style:left="{r.x * 100}%" style:top="{r.y * 100}%" style:width="calc({r.w * 100}% - 2px)" style:height="calc({r.h * 100}% - 2px)"></i>{/each}</span>
{/snippet}

<div class="wrap" bind:this={root}>
  <button class="icon" aria-label="Layout" title="Layout" aria-expanded={open} onclick={() => (open = !open)}><Icon name="grid" /></button>
  {#if open}
    <div class="menu" transition:pop={{ y: -6, duration: 130 }}>
      <div class="presets">
        {#each Object.entries(layouts) as [k, l]}
          <button class={{ on: store.layout === k }} aria-pressed={store.layout === k} onclick={() => { store.setLayout(k as LayoutName); open = false }}>{@render pic(l.tree)}{l.label}</button>
        {/each}
      </div>
      <p>Drag a border to resize. Drag a pane’s title, or a row in the side bar, to the middle of another pane to swap them, or to its edge to split it.</p>
      <h3>Workspaces</h3>
      {#each prefs.workspaces as w (w.name)}
        <div class="space"><button onclick={() => { store.openWorkspace(w.name); open = false }}>{@render pic(w.tree)}<b>{w.name}</b></button><button class="icon" aria-label="Delete workspace {w.name}" onclick={() => { prefs.workspaces = prefs.workspaces.filter((x) => x.name !== w.name); savePrefs() }}><Icon name="close" /></button></div>
      {/each}
      <form onsubmit={save}><input class="field" id="space-name" aria-label="Workspace name" placeholder="Name this layout and its panes" bind:value={name} /><button class="btn" disabled={!name.trim()}>Save</button></form>
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  .menu { position: absolute; right: 0; top: 36px; z-index: 40; width: 350px; max-width: calc(100vw - 24px); padding: 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 14px 40px rgb(0 0 0 / .2); }
  .presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .presets button { display: grid; justify-items: center; align-content: start; gap: 6px; padding: 9px 2px; border-radius: var(--r); font-size: 13px; line-height: 1.25; }
  .presets button:hover, .space button:hover { background: var(--soft); } .on { font-weight: 680; }
  .pic { position: relative; width: 50px; height: 34px; flex: none; } .pic i { position: absolute; background: var(--dim); opacity: .45; border-radius: 1.5px; } .on .pic i { background: var(--accent); opacity: 1; }
  .space { display: flex; align-items: center; } .space button:first-child { flex: 1; display: flex; align-items: center; gap: 12px; padding: 6px 8px; border-radius: var(--r); text-align: left; font-size: 14px; } .space b { font-weight: 600; overflow-wrap: anywhere; }
  h3 { font-size: 14px; margin: 14px 4px 6px; }
  p { margin: 8px 4px 0; font-size: 13px; line-height: 1.45; color: var(--dim); }
  form { display: flex; gap: 8px; margin: 6px 4px 2px; } form input { flex: 1; }
</style>
