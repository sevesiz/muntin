<!-- Panes and the borders between them. Panes keep their state when the layout changes. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { EASE, still } from '../motion'
  import { even, moveLines, place, type Line } from '../layout'
  import { store } from '../store.svelte'
  import Pane from './Pane.svelte'
  let { hover, inert }: { hover: { x: number; y: number; keys?: boolean } | null; inert: boolean } = $props()
  let el = $state<HTMLElement>()
  let held = $state<string[]>([])
  const p = $derived(place(store.tree))
  /** Panes glide to their new place. Their contents are laid out once, at the new size. */
  let was = new Map<number, { x: number; y: number }>()
  $effect(() => {
    const now = new Map(p.panes.map((r) => [r.slot, { x: r.x, y: r.y }]))
    const old = was
    was = now
    if (!old.size || untrack(() => held.length) || still()) return
    for (const [slot, r] of now) {
      const o = old.get(slot), node = el?.querySelector(`[data-slot="${slot}"]`)
      if (!node || (o && o.x === r.x && o.y === r.y)) continue
      const from = o ? { transform: `translate(${(o.x - r.x) * el!.clientWidth}px, ${(o.y - r.y) * el!.clientHeight}px)` } : { opacity: 0, transform: 'scale(.97)' }
      node.animate([from, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE })
    }
  })
  let pressed = $state(false)
  $effect(() => { if (!pressed) store.front = store.at })
  /** A very narrow window shows panes in a scrolling list. */
  const stack = $derived(store.area.w < 560 && p.panes.length > 1)
  const key = (l: Line) => [...l.path, l.i].join('.')
  const pct = (n: number) => `${n * 100}%`
  const same = (l: Line) => p.lines.filter((o) => o.dir === l.dir && Math.abs(o.at - l.at) < 0.002)
  const min = (l: Line) => (l.dir === 'row' ? 150 / store.area.w : 96 / store.area.h)

  function grab(e: PointerEvent, l: Line) {
    if (e.button) return
    e.preventDefault()
    const line = e.currentTarget as HTMLElement, box = el!.getBoundingClientRect(), row = l.dir === 'row'
    const start = store.tree
    // Borders in one straight line move together. Alt moves only this one.
    const lines = e.altKey ? [l] : same(l)
    const stops = p.lines.filter((o) => o.dir === l.dir && !lines.includes(o)).map((o) => o.at)
    held = lines.map(key)
    line.setPointerCapture(e.pointerId)
    const move = (e: PointerEvent) => {
      const size = row ? box.width : box.height
      const to = ((row ? e.clientX - box.left : e.clientY - box.top)) / size
      const stop = stops.find((s) => Math.abs(s - to) * size < 7)
      store.tree = moveLines(start, lines, stop ?? to, min(l))
    }
    const stopMoving = () => { held = []; line.removeEventListener('pointermove', move) }
    line.addEventListener('pointermove', move)
    line.addEventListener('lostpointercapture', stopMoving, { once: true })
  }
  function nudge(e: KeyboardEvent, l: Line) {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by || (l.dir === 'row') !== /Left|Right/.test(e.key)) return
    e.preventDefault()
    store.tree = moveLines(store.tree, e.altKey ? [l] : same(l), l.at + by * 0.02, min(l))
  }
</script>

<svelte:window onpointerdowncapture={() => (pressed = true)} onpointerupcapture={() => setTimeout(() => (pressed = false))} onpointercancelcapture={() => (pressed = false)} ondragendcapture={() => (pressed = false)} />

<div class={['grid scroll', { stack, many: p.panes.length > 1, drag: held.length }]} bind:this={el} bind:clientWidth={store.area.w} bind:clientHeight={store.area.h} {inert}>
  {#each p.panes as r (r.slot)}
    <div class="slot" data-slot={r.slot} style:left={pct(r.x)} style:top={pct(r.y)} style:width={pct(r.w)} style:height={pct(r.h)}><Pane cell={store.cells[r.slot] ?? null} i={r.slot} {hover} /></div>
  {/each}
  {#if !stack}
    {#each p.lines as l (key(l))}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class={['line', l.dir, { held: held.includes(key(l)) }]} role="separator" tabindex="0" aria-label="Resize panes" aria-orientation={l.dir === 'row' ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(l.at * 100)}
        title="Drag to resize. Double-click to even out. Hold Alt to move only this border."
        style:left={pct(l.dir === 'row' ? l.at : l.from)} style:top={pct(l.dir === 'row' ? l.from : l.at)} style:width={l.dir === 'row' ? '9px' : pct(l.to - l.from)} style:height={l.dir === 'row' ? pct(l.to - l.from) : '9px'}
        onpointerdown={(e) => grab(e, l)} ondblclick={() => (store.tree = even(store.tree, l.path))} onkeydown={(e) => nudge(e, l)}></div>
    {/each}
  {/if}
</div>

<style>
  .grid { flex: 1; position: relative; overflow: hidden; } .many { border-top: 1px solid var(--line); }
  .slot { position: absolute; }
  .line { position: absolute; z-index: 3; touch-action: none; outline: 0; } .line.row { margin-left: -4px; cursor: col-resize; } .line.col { margin-top: -4px; cursor: row-resize; }
  .line::after { content: ''; position: absolute; background: var(--accent); opacity: 0; transition: opacity .12s; } .line.row::after { inset: 0 3px; } .line.col::after { inset: 3px 0; }
  .line:hover::after, .line:focus-visible::after, .held::after { opacity: 1; }
  .drag :global(.pane) { pointer-events: none; }
  .stack { overflow-y: auto; } .stack .slot { position: static; width: 100% !important; height: 300px !important; border-bottom: 1px solid var(--line); }
</style>
