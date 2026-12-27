<!-- What a command without a window of its own shows: Claude Code's screen, a text, or the link of Remote Control. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { copy } from '../copy'
  import { untrack } from 'svelte'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  const { id, command = '', wait, mirror, stay, said } = untrack(() => store.menu!), menus = store.menus
  const s = $derived(store.get(id)), waking = $derived(wait && s?.run !== 'ready'), remote = $derived(command === '/remote-control' && !mirror ? s?.remote : undefined)
  let done = 0
  const close = () => (store.menu = null)
  $effect(() => {
    const timer = setInterval(() => {
      // A question before it starts, or a start that failed, is shown elsewhere.
      if (wait) { if (s?.blocked || (s?.run === 'off' && ++done > 8)) close(); return }
      if (mirror) { done = menus.boxed(id) ? done + 1 : 0; if (done > 2 && !stay) close() }
    }, 300)
    return () => { clearInterval(timer); if (mirror) void menus.closeMenu(id) }
  })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(close)}>
  <div class={['box', { wide: mirror }]} transition:pop|global role="dialog" aria-modal="true" aria-label={command} tabindex="-1" {@attach focus}>
    <h2>{remote ? 'Remote Control is on' : command}</h2>
    {#if wait}
      <p role="status">{waking ? `Waking “${s?.title}”…` : 'One moment…'}</p>
      <div class="acts"><button class="btn" onclick={close}>Cancel</button></div>
    {:else if said}
      <div class="scroll text">{#each said.split('\n') as l}<p class={{ gap: !l }}>{l.trim()}</p>{/each}</div>
      <div class="acts"><button class="btn" onclick={close}>Close</button></div>
    {:else if mirror && s}
      <div class="screen">{#await import('./Terminal.svelte') then T}<T.default {s} bare />{/await}</div>
      <div class="acts"><p>{stay ? 'This is what Claude Code shows.' : 'Use the keys named above. It closes by itself when it is done.'}</p><button class="btn end" onclick={close}>Close</button></div>
    {:else if remote}
      <p>Continue “{s?.title}” in the Claude app on your phone, or at claude.ai. It works while this computer is on.</p>
      <p class="url">{remote}</p>
      <div class="acts"><button class="btn go" onclick={() => copy(remote)}>Copy link</button><button class="btn" onclick={() => { store.driver?.link(remote); close() }}>Open in browser</button><button class="btn" onclick={() => { close(); store.driver?.command(id, '/remote-control') }}>QR code or turn off</button><button class="btn" onclick={close}>Close</button></div>
    {/if}
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: fit-content; min-width: min(480px, 100%); max-width: min(900px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); outline: 0; }
  .text { display: grid; gap: 4px; min-height: 0; } .text p { color: var(--ink); } .gap { height: 8px; }
  .wide { width: min(980px, 100%); } .screen { display: flex; flex-direction: column; height: min(560px, calc(100vh - 300px)); border-radius: var(--r); overflow: hidden; } .end { margin-left: auto; }
  h2 { margin: 0; font-size: 18px; } p { margin: 0; max-width: 64ch; color: var(--dim); font-size: 14.5px; overflow-wrap: anywhere; } .url { font: 13px/1.6 var(--mono); color: var(--ink); user-select: text; }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
</style>
