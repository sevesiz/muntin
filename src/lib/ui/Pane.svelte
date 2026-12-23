<script lang="ts">
  import { store } from '../store.svelte'
  import { gist } from '../activity'
  import { within, zoneOf } from '../hover'
  import { prefs, sessionChoices } from '../settings.svelte'
  import type { Side } from '../layout'
  import { cellKey, monitorKinds, monitorLabel, turnText, type Cell, type MonitorKind } from '../types'
  import Allow from './Allow.svelte'
  import Badges from './Badges.svelte'
  import Changes from './Changes.svelte'
  import Doing from './Doing.svelte'
  import Editor from './Editor.svelte'
  import Icon from './Icon.svelte'
  import Mark from './Mark.svelte'
  import Monitor from './Monitor.svelte'
  import SessionMenu from './SessionMenu.svelte'
  import SessionView from './SessionView.svelte'
  import Status from './Status.svelte'

  let { cell, i, hover }: { cell: Cell | null; i: number; hover: { x: number; y: number; keys?: boolean } | null } = $props()
  let w = $state(0), h = $state(0), el = $state<HTMLElement>()
  let zone = $state<Side | 'middle' | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined, rest = { x: 0, y: 0 }
  let form = $state(false), name = $state(''), command = $state('')

  const alone = $derived(store.slots.length === 1)
  const small = $derived(!alone && w > 0 && (w < 430 || h < 340))
  const s = $derived(cell?.kind === 'session' ? store.get(cell.id) : undefined)
  const title = $derived(store.title(cell))
  /** Shown when this session has a model of its own, so sessions being compared can be told apart. */
  const model = $derived.by(() => { const own = s && prefs.options[s.id]?.model; return own ? s.model || sessionChoices.model.find(([v]) => v === own)?.[1] || own : '' })
  const lifted = $derived(!!cell && !!store.peek && cellKey(store.peek.cell) === cellKey(cell))
  const asked = $derived(s?.turns.findLast((t) => t.role === 'user'))

  const lift = (pinned: boolean) => { stop(); if (cell) store.openPeek(cell, pinned, el?.getBoundingClientRect()) }
  /** After Esc, the pane under the pointer waits until the pointer has been elsewhere. */
  let left = $state.raw<typeof hover>(null)
  const under = (p: { x: number; y: number }) => { const r = el!.getBoundingClientRect(); return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom }
  /** Opens after the pointer rests here, but never while you are typing elsewhere. */
  function move(e: PointerEvent) {
    // A pane that grows just then would take the click on Allow or Deny.
    if ((e.target as Element).closest('.allow')) return stop()
    if (!within(zoneOf(el!.getBoundingClientRect(), prefs.hoverZone, prefs.hoverSize), e.clientX, e.clientY)) return stop()
    // A hand is never quite still.
    if (timer && Math.hypot(e.clientX - rest.x, e.clientY - rest.y) < 14) return
    stop()
    if (!document.hasFocus()) return
    if (store.back === true) store.back = { x: e.clientX, y: e.clientY }
    if (store.back && Math.hypot(e.clientX - store.back.x, e.clientY - store.back.y) < 60) return
    store.back = null
    rest = { x: e.clientX, y: e.clientY }
    if (e.pointerType !== 'mouse' || e.buttons || !cell || alone || store.peek || prefs.hover === 'off' || (prefs.hover === 'small' && !small && store.slots.length < 3) || getSelection()?.toString()) return
    // Right after a pane closes, the pointer must travel before another can open.
    if (hover && hover !== left && (hover.keys ? under(hover) : Math.hypot(e.clientX - hover.x, e.clientY - hover.y) < 40)) return
    const t = document.activeElement
    if ((t instanceof HTMLTextAreaElement && t.value.trim()) || t?.closest('.cm-editor, .xterm')) return
    timer = setTimeout(() => { timer = undefined; if (document.hasFocus() && (store.at === i || Date.now() - store.touched > 1200) && !store.peek && !store.switcher && store.settings === null) lift(false) }, prefs.hoverDelay)
  }
  function stop() { clearTimeout(timer); timer = undefined }
  $effect(() => stop)

  const dragged = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t === 'application/x-pane' || t === 'application/x-cell')
  /** Near an edge the pane is split there; in the middle the two panes swap. */
  function aim(e: DragEvent): Side | 'middle' {
    const r = el!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    const [near, side] = ([[x, 'left'], [1 - x, 'right'], [y, 'top'], [1 - y, 'bottom']] as [number, Side][]).sort((a, b) => a[0] - b[0])[0]!
    return near < 0.25 ? side : 'middle'
  }
  function drop(e: DragEvent) {
    if (!dragged(e)) return
    e.preventDefault()
    zone = null
    const to = aim(e), cell = e.dataTransfer?.getData('application/x-cell')
    if (cell) return store.drop(JSON.parse(cell), i, to)
    const from = Number(e.dataTransfer?.getData('application/x-pane'))
    if (!Number.isInteger(from) || from === i) return
    if (to === 'middle') store.swap(from, i)
    else store.move(from, i, to)
  }
  const add = (view: Exclude<MonitorKind, 'command'>) => { store.put(i, { kind: 'monitor', view }); store.at = i }
  function addCommand(e: SubmitEvent) {
    e.preventDefault()
    if (!name.trim() || !command.trim()) return
    store.put(i, { kind: 'monitor', view: 'command', name: name.trim(), command: command.trim(), every: 30, folder: store.current?.folder })
    form = false; name = ''; command = ''
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class={['pane', { alone, on: store.at === i && !alone }]} aria-label={title || 'Empty pane'} bind:this={el} bind:clientWidth={w} bind:clientHeight={h}
  onpointerdown={() => { stop(); store.at = i; if (s && !small) store.markRead(s.id) }} onfocusin={() => (store.at = i)}
  oncontextmenu={(e) => { if (s && !s.parent) store.openPanel(e, s.id) }}
  onpointermove={move} onpointerleave={() => { stop(); if (!store.peek) left = hover }}
  ondragover={(e) => { if (dragged(e)) { e.preventDefault(); zone = aim(e) } }} ondragleave={(e) => { if (!el?.contains(e.relatedTarget as Node)) zone = null }} ondrop={drop}>
  {#if cell}
    {#if !alone}
      <div class="bar" role="group" aria-label="{title} controls" draggable="true" ondragstart={(e) => { stop(); e.dataTransfer?.setData('application/x-pane', String(i)) }}>
        <b>{title}{#if model}<small>{model}</small>{/if}</b>
        {#if s}<Badges session={s.id} />{#if !small}<Status {s} />{/if}<SessionMenu {s} />{/if}
        <button class="icon" aria-label="Change what this pane shows" title="Show another session here" onclick={() => { store.at = i; store.switcher = 'replace' }}><Icon name="swap" /></button>
        <button class="icon" aria-label="Enlarge {title}" onclick={() => lift(true)}><Icon name="expand" /></button>
        <button class="icon" aria-label="Close {title}" title="Close" onclick={() => store.put(i, null)}><Icon name="close" /></button>
      </div>
    {/if}
    {#if lifted}<div class="gone"></div>
    {:else if s && small}
      <button class="mini" onclick={() => lift(true)}>
        <span class="q">{asked ? turnText(asked).split('\n')[0] : ''}</span>
        {#if s.status === 'running' && !s.blocked}<Doing {s} lines={h > 210 ? 4 : 2} clamp={2} />{#if store.agentsOf(s.id).length}<span class="q">{store.agentsOf(s.id).filter((a) => a.status === 'running').length} agents working</span>{/if}
        {:else}<span class="a">{s.blocked ?? (gist(s) || (s.unreadable ? 'Muntin can’t read this conversation. The terminal still works.' : store.driver && s.path && !s.loaded ? 'Reading the conversation' : s.turns.length ? '' : 'No messages yet'))}</span>{/if}
        <Status {s} />
      </button>
      {#if s.ask}<Allow {s} />{/if}
    {:else if s}{#key s.view ?? s.id}<SessionView {s} center={alone} dense={!alone} front={alone || store.front === i} />{/key}
    {:else if cell.kind === 'monitor'}<Monitor {cell} />
    {:else if cell.kind === 'file'}<Editor {cell} />
    {:else if cell.kind === 'changes'}<Changes {cell} />{/if}
  {:else if form}
    <form class="add" onsubmit={addCommand}>
      <input class="field" id="cmd-name-{i}" aria-label="Name" placeholder="Name" bind:value={name} />
      <input class="field" id="cmd-run-{i}" aria-label="Command" placeholder="Command, such as git status" bind:value={command} />
      <div><button class="btn go">Add</button> <button class="btn" type="button" onclick={() => (form = false)}>Cancel</button></div>
    </form>
  {:else}
    <div class="add scroll">
      {#if h > 260}<Mark size={44} />{/if}
      {#if store.ready}<button class="btn go" onclick={() => { store.at = i; store.switcher = 'replace' }}>Open a session</button>{:else}<span>Finding your sessions</span>{/if}
      <div class="kinds">{#each monitorKinds as v}<button onclick={() => add(v)}>{monitorLabel[v]}</button>{/each}<button onclick={() => (form = true)}>Custom command</button></div>
      {#if store.current}{const folder = $derived(store.current.folder)}<div class="kinds"><button onclick={() => { store.at = i; store.openFile(folder) }}>Edit a file</button><button onclick={() => { store.at = i; store.openChanges(folder) }}>Git changes</button></div>{/if}
      {#if !alone}<button class="icon shut" aria-label="Remove this empty pane" title="Remove this pane" onclick={() => store.closeSlot(i)}><Icon name="close" /></button>{/if}
    </div>
  {/if}
  {#if zone}<div class={['zone', zone]}></div>{/if}
</section>

<style>
  .pane { height: 100%; display: flex; flex-direction: column; background: var(--bg); overflow: hidden; position: relative; }
  .pane:not(.alone) { box-shadow: 0 0 0 1px var(--line); }
  .on::after { content: ''; position: absolute; inset: 0; border: 1.5px solid var(--dim); pointer-events: none; transition: opacity .15s; @starting-style { opacity: 0; } }
  .zone { transition: inset .16s cubic-bezier(.2,.8,.2,1); position: absolute; inset: 0; z-index: 2; border: 2px solid var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); pointer-events: none; }
  .zone.left { right: 50%; } .zone.right { left: 50%; } .zone.top { bottom: 50%; } .zone.bottom { top: 50%; }
  .shut { position: absolute; top: 6px; right: 6px; }
  .bar { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 14px; font-size: 14px; flex: none; cursor: grab; min-height: 38px; }
  .bar b { flex: 1; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar small { font-size: 13px; font-weight: 400; color: var(--dim); margin-left: 8px; }
  .bar :global(.icon) { opacity: 0; transition: opacity .12s, background .12s; width: 26px; height: 26px; margin-left: -4px; }
  .pane:hover .bar :global(.icon), .bar :global(.icon:focus-visible), .bar :global(.icon[aria-expanded='true']) { opacity: 1; }
  .mini { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 5px; padding: 0 14px 12px; text-align: left; font-size: 14px; line-height: 1.45; overflow: hidden; }
  .q { color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none; max-width: 100%; }
  .a { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
  .mini > :global(:last-child) { margin-top: auto; }
  .gone { flex: 1; background: var(--soft); }
  .add { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 10px; padding: 14px; font-size: 14px; }
  .kinds { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 14px; color: var(--dim); }
  .kinds button { min-height: 26px; } .kinds button:hover { color: var(--ink); text-decoration: underline; }
  .add input { width: min(260px, 100%); }
</style>
