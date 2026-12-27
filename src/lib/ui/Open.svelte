<!-- What is on screen, in order, and the sessions that aren't. Rows can be dragged to reorder them or into the layout. -->
<script lang="ts">
  import { flip } from 'svelte/animate'
  import { glide, pop } from '../motion'
  import { prefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base, cellKey, type Cell, type Session } from '../types'
  import Icon, { tabIcon, type IconName } from './Icon.svelte'
  import Status from './Status.svelte'

  const rows = $derived(store.slots.map((slot) => ({ slot, cell: store.cells[slot] ?? null })))
  const shown = $derived(new Set(rows.flatMap((r) => (r.cell?.kind === 'session' ? [r.cell.id] : []))))
  const rest = $derived(store.sessions.filter((s) => !shown.has(s.id) && !s.fresh))
  const running = $derived(rest.filter((s) => s.awake || s.status !== 'idle'))
  const recent = $derived(rest.filter((s) => !running.includes(s)).sort((a, b) => Number(prefs.pinned.includes(b.id)) - Number(prefs.pinned.includes(a.id))).slice(0, 12))
  let over = $state<number | null>(null)

  const icon = (c: Cell): IconName => (c.kind === 'monitor' ? (c.view === 'command' ? 'terminal' : tabIcon[c.view]) : c.kind === 'session' ? (store.get(c.id)?.cloud ? 'cloud' : 'reply') : 'files')
  const note = (c: Cell) => (c.kind === 'session' ? base(store.get(c.id)?.folder ?? '') : c.kind === 'monitor' ? 'Dashboard' : base(c.folder))
  const has = (e: DragEvent, type: string) => !!e.dataTransfer?.types.includes(type)
  function drop(e: DragEvent, to: number) {
    over = null
    const from = e.dataTransfer?.getData('application/x-pane')
    if (!from) return
    e.preventDefault()
    e.stopPropagation()
    store.reorder(store.slots.indexOf(Number(from)), to)
  }
  /** A session or dashboard dropped on the list opens in a pane of its own. */
  function add(e: DragEvent) {
    const cell = e.dataTransfer?.getData('application/x-cell')
    if (!cell) return
    e.preventDefault()
    store.beside(JSON.parse(cell))
  }
  function key(e: KeyboardEvent, i: number) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    store.reorder(i, i + (e.key === 'ArrowUp' ? -1 : 1))
  }
</script>

{#snippet other(s: Session)}
  {const elsewhere = $derived(store.tabOf(s.id))}
  <div class="row" role="group" aria-label={s.title} draggable="true" ondragstart={(e) => e.dataTransfer?.setData('application/x-cell', JSON.stringify({ kind: 'session', id: s.id }))} oncontextmenu={(e) => store.openPanel(e, s.id)}>
    <button class="main" title={elsewhere ? 'Go to its tab' : 'Open in a new pane'} onclick={() => store.show(s.id)}><b>{s.title}</b><small>{base(s.folder)}, {elsewhere ? `in “${store.tabTitle(elsewhere)}”` : s.when}</small></button>
    <Status {s} />
    <span class="acts">
      <button class="icon" aria-label="Show {s.title} in the current pane" title="Show in the current pane" onclick={() => store.show(s.id, 'replace')}><Icon name="swap" /></button>
      {#if s.awake && s.status === 'idle' && s.run !== 'elsewhere'}<button class="icon" aria-label="Put {s.title} to sleep" title="Put to sleep" onclick={() => store.sleep(s.id)}><Icon name="sleep" /></button>{/if}
    </span>
  </div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="scroll body" ondragover={(e) => { if (has(e, 'application/x-cell')) e.preventDefault() }} ondrop={add}>
  <div class="list">
    {#each rows as { slot, cell }, i (cell ? cellKey(cell) : `empty ${slot}`)}
      <div class={['row', { on: store.at === slot, over: over === i }]} role="group" aria-label={cell ? store.title(cell) : 'Empty pane'} animate:flip={glide()} in:pop={{ y: 4 }}
        draggable="true" ondragstart={(e) => e.dataTransfer?.setData('application/x-pane', String(slot))} ondragover={(e) => { if (has(e, 'application/x-pane')) { e.preventDefault(); over = i } }} ondragleave={() => (over = null)} ondrop={(e) => drop(e, i)}
        oncontextmenu={(e) => { if (cell?.kind === 'session') store.openPanel(e, cell.id) }}>
        {#if cell}
          {const s = $derived(cell.kind === 'session' ? store.get(cell.id) : undefined)}
          <Icon name={icon(cell)} />
          <button class="main" title="Drag to move it. Alt with an arrow key also works." onkeydown={(e) => key(e, i)} onclick={() => { store.at = slot; if (s) store.markRead(s.id) }}><b>{store.title(cell)}</b><small>{note(cell)}</small></button>
          {#if s}<Status {s} />{/if}
          <span class="acts">
            <button class="icon" aria-label="Change {store.title(cell)}" title="Show another session here" onclick={() => { store.at = slot; store.switcher = 'replace' }}><Icon name="swap" /></button>
            <button class="icon" aria-label="Take {store.title(cell)} off the screen" title={s ? 'Take off the screen. The session is kept.' : 'Close'} onclick={() => store.closePane(slot)}><Icon name="close" /></button>
          </span>
        {:else}
          <Icon name="plus" /><button class="main" onclick={() => { store.at = slot; store.switcher = 'replace' }}><b class="none">Empty pane</b></button>
          {#if rows.length > 1}<span class="acts"><button class="icon" aria-label="Remove this empty pane from the layout" title="Remove" onclick={() => store.closeSlot(slot)}><Icon name="close" /></button></span>{/if}
        {/if}
      </div>
    {/each}
  </div>
  <button class="btn more" onclick={() => (store.switcher = 'split')}>Open sessions</button>
  {#if running.length}<h3>Running, not on screen</h3>{#each running as s (s.id)}{@render other(s)}{/each}{/if}
  {#if recent.length}<h3>Recent</h3>{#each recent as s (s.id)}{@render other(s)}{/each}{/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px 8px 12px; font-size: 14px; }
  .row { position: relative; display: flex; align-items: center; gap: 9px; padding: 5px 8px; border-radius: var(--r); cursor: grab; } .row:hover, .on { background: var(--soft); }
  .row > :global(svg) { color: var(--dim); } .on > :global(svg) { color: var(--accent); }
  /* The row has that icon already. */
  .row > :global(svg ~ .cloud svg) { display: none; }
  .over { box-shadow: 0 0 0 1.5px var(--accent); }
  .main { flex: 1; display: grid; text-align: left; line-height: 1.35; cursor: inherit; } b, small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } b { font-weight: 550; } .on b { font-weight: 680; } small { font-size: 12.5px; color: var(--dim); } .none { color: var(--dim); }
  .acts { display: none; margin-right: -4px; } .row:hover .acts, .row:focus-within .acts { display: flex; } .row:is(:hover, :focus-within) > :global(.running), .row:is(:hover, :focus-within) > :global(.waiting) { display: none; }
  .acts .icon { width: 26px; height: 26px; } .acts .icon:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); }
  .more { width: calc(100% - 16px); margin: 8px 8px 0; }
  h3 { margin: 18px 8px 4px; font-size: 13px; font-weight: 650; color: var(--dim); }
</style>
