<!-- Shown at the top when a new version has been downloaded. -->
<script lang="ts">
  import { store } from '../store.svelte'
  const u = store.update
  let button = $state<HTMLElement>(), box = $state<HTMLElement>()
  const n = $derived(u.busy === 1 ? '1 Codex session is' : `${u.busy} Codex sessions are`)
  function place() { const r = button!.getBoundingClientRect(); box!.style.top = `${r.bottom + 6}px`; box!.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 328))}px` }
</script>

{#if u.ready}
  <button class="up" bind:this={button} aria-haspopup="dialog" onclick={() => box!.togglePopover({ source: button } as TogglePopoverOptions)}>{u.waiting ? 'Updates when idle' : 'Update'}</button>
  <div class="box" role="dialog" aria-label="Update" popover bind:this={box} onbeforetoggle={(e) => e.newState === 'open' && requestAnimationFrame(place)}>
    <b>Muntin {u.ready} is ready</b>
    <p>Muntin closes, updates and opens again with the same tabs. Claude Code’s sessions keep working meanwhile.</p>
    {#if u.busy}<p>{n} working and would be stopped.</p>{/if}
    {#if u.files.length}<p class="bad" role="alert">Save {u.files.length === 1 ? 'this file' : 'these files'} first. An update would lose your changes.</p>
      {#each u.files as f (f.folder + f.path)}<button class="file" onclick={() => { box!.hidePopover(); store.openFile(f.folder, f.path) }}>{f.path}</button>{/each}{/if}
    {#if u.error}<p class="bad" role="alert">{u.error}</p>{/if}
    <div class="do">
      {#if u.waiting}<button class="btn go" onclick={() => (u.waiting = false)}>Don’t update yet</button>
      {:else if u.busy}<button class="btn go" onclick={() => { u.waiting = true; box!.hidePopover() }}>Update when they finish</button><button class="btn" onclick={() => u.install()}>Stop them and update</button>
      {:else}<button class="btn go" onclick={() => u.install()}>Restart and update</button>{/if}
      <button class="link" onclick={() => store.driver?.link(`https://github.com/sevesiz/muntin/releases/tag/v${u.ready}`)}>What’s new</button>
    </div>
  </div>
{/if}

<style>
  .up { height: 26px; padding: 0 11px; margin-right: 6px; border-radius: 6px; font-size: 13.5px; font-weight: 600; white-space: nowrap; background: var(--accent); color: var(--accent-ink); }
  .box { position: fixed; inset: auto; width: 320px; margin: 0; padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); color: var(--ink); box-shadow: 0 12px 34px rgb(0 0 0 / .2); font-size: 14px; line-height: 1.5; }
  p { margin: 6px 0 0; color: var(--dim); } .bad { color: var(--del); overflow-wrap: anywhere; }
  .file { display: block; margin-top: 4px; text-align: left; font: 13px/1.5 var(--mono); overflow-wrap: anywhere; text-decoration: underline; text-underline-offset: 3px; }
  .do { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; } .link { color: var(--dim); text-decoration: underline; text-underline-offset: 3px; } .link:hover { color: var(--ink); }
</style>
