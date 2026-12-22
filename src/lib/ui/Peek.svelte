<!-- A pane raised over the layout. It goes back down when the pointer moves to the margin, unless text is unsent. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { within } from '../hover'
  import { backdrop } from '../backdrop'
  import { fade, lift } from '../motion'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { unsaved } from '../files.svelte'
  import { cellKey, type Cell } from '../types'
  import Changes from './Changes.svelte'
  import Editor from './Editor.svelte'
  import Icon from './Icon.svelte'
  import Monitor from './Monitor.svelte'
  import SessionMenu from './SessionMenu.svelte'
  import SessionView from './SessionView.svelte'
  import Status from './Status.svelte'
  import Verify from './Verify.svelte'

  let { peek: opened, onclosed }: { peek: { cell: Cell; pinned: boolean; from?: DOMRect }; onclosed: (at: { x: number; y: number } | null) => void } = $props()
  // Kept from when it opened: the store lets go of it before the closing animation ends.
  const peek = untrack(() => opened)
  const s = $derived(peek.cell.kind === 'session' ? store.get(peek.cell.id) : undefined)
  const title = $derived(store.title(peek.cell))
  let entered = false
  let timer: ReturnType<typeof setTimeout> | undefined

  // Closed with the keyboard, the pointer may still rest on a pane. That one must not grow again at once.
  let clicked = false
  $effect(() => () => { if (!clicked) onclosed(null) })
  function close(e: PointerEvent | MouseEvent) { clearTimeout(timer); clicked = true; store.closePeek(); onclosed({ x: e.clientX, y: e.clientY }) }
  let panel = $state<HTMLElement>()
  function margin(e: PointerEvent) {
    if (panel && prefs.leaveMargin && within(panel.getBoundingClientRect(), e.clientX, e.clientY, prefs.leaveMargin)) { clearTimeout(timer); timer = undefined; return }
    if (e.target !== e.currentTarget || !entered || timer || prefs.leaveDelay < 0) return
    timer = setTimeout(() => {
      timer = undefined
      const { cell } = peek
      const unsent = s ? (store.drafts[s.id] ?? '').trim() || store.pictures[s.id]?.length : cell.kind === 'file' && unsaved().some((b) => b.folder === cell.folder && b.path === cell.path)
      if (!store.peek?.pinned && !unsent && !store.verify && !store.switcher && store.settings === null) close(e)
    }, prefs.leaveDelay)
  }
  function inside() { entered = true; clearTimeout(timer); timer = undefined }
  $effect(() => () => clearTimeout(timer))
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global onpointermove={margin} {@attach backdrop(close)}>
  {#key cellKey(peek.cell)}
    <div class="panel" bind:this={panel} role="dialog" oncontextmenu={(e) => { if (s && !s.parent) store.openPanel(e, s.id) }} aria-label={title} tabindex="-1" onpointerenter={inside} in:lift|global={{ from: peek.from }} out:lift|global={{ from: peek.from, duration: 150 }}>
      <div class="bar"><b>{title}</b>{#if s}<span>{s.folder}</span><Status {s} /><SessionMenu {s} />{/if}<button class="icon" aria-label="Close" onclick={close}><Icon name="close" /></button></div>
      <div class="in">
        <div class="view">{#if s}<SessionView {s} autofocus />{:else if peek.cell.kind === 'monitor'}<Monitor cell={peek.cell} />{:else if peek.cell.kind === 'file'}<Editor cell={peek.cell} />{:else if peek.cell.kind === 'changes'}<Changes cell={peek.cell} />{/if}</div>
        {#if store.verify}<aside><Verify /></aside>{/if}
      </div>
    </div>
  {/key}
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 10; display: grid; place-items: center; padding: 28px; background: light-dark(rgb(255 255 255 / .66), rgb(0 0 0 / .6)); }
  .panel { grid-area: 1 / 1; width: min(1040px, 100% - 60px); height: 100%; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 24px 70px rgb(0 0 0 / .25); overflow: hidden; outline: 0; transform-origin: 0 0; }
  .bar { display: flex; align-items: center; gap: 12px; padding: 7px 8px 7px 20px; font-size: 14.5px; flex: none; }
  .bar b { font-weight: 680; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .bar span { color: var(--dim); flex: 1; } .bar b:nth-last-child(2) { flex: 1; } .bar > :global(.icon) { margin-left: -6px; }
  .in { flex: 1; min-height: 0; display: flex; } .view { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  aside { width: 350px; flex: none; border-left: 1px solid var(--line); }
  @media (max-width: 760px) { .back { padding: 14px; } .panel { width: 100%; } aside { position: absolute; inset: 14px; width: auto; border: 0; } }
</style>
