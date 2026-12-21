<!-- A button with a menu. The menu is in the top layer, so small panes can't cut it off. -->
<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte'
  type Item = { label: string; keys?: string; run: () => void } | null
  let { label, icon = 'more', items }: { label: string; icon?: IconName; items: Item[] } = $props()
  let menu = $state<HTMLElement>(), button = $state<HTMLElement>(), open = $state(false)
  function place() {
    const r = button!.getBoundingClientRect(), m = menu!
    m.style.left = `${Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8))}px`
    m.style.top = `${r.bottom + 4 + m.offsetHeight > innerHeight ? Math.max(8, r.top - m.offsetHeight - 4) : r.bottom + 4}px`
  }
  function toggled(e: ToggleEvent) { open = e.newState === 'open'; if (open) { place(); menu!.querySelector('button')?.focus() } }
  function key(e: KeyboardEvent) {
    const all = [...menu!.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus() }
    else if (e.key === 'Escape') { e.stopPropagation(); menu!.hidePopover(); button!.focus() }
  }
</script>

<button class="icon" bind:this={button} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onclick={() => menu!.togglePopover({ source: button } as TogglePopoverOptions)}><Icon name={icon} /></button>
<div class="menu" role="menu" tabindex="-1" popover bind:this={menu} ontoggle={toggled} onkeydown={key}>
  {#if open}{#each items as it}{#if it}<button role="menuitem" onclick={() => { menu!.hidePopover(); it.run() }}>{it.label}{#if it.keys}<kbd>{it.keys}</kbd>{/if}</button>{:else}<hr />{/if}{/each}{/if}
</div>

<style>
  .menu { position: fixed; inset: auto; margin: 0; min-width: 210px; padding: 5px; background: var(--panel); color: var(--ink); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 12px 34px rgb(0 0 0 / .2); font-size: 14px; opacity: 0; translate: 0 -6px; transition: opacity .12s, translate .12s, display .12s allow-discrete, overlay .12s allow-discrete; }
  .menu:popover-open { opacity: 1; translate: none; @starting-style { opacity: 0; translate: 0 -6px; } }
  .menu button { display: flex; align-items: center; justify-content: space-between; gap: 20px; width: 100%; padding: 6px 10px; border-radius: 6px; text-align: left; } .menu button:hover, .menu button:focus-visible { background: var(--soft); outline: 0; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 5px 0; }
</style>
