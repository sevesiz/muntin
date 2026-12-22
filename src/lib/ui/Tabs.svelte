<!-- Tabs along the top. Each has its own layout, so related sessions can be kept together. -->
<script lang="ts">
  import { flip } from 'svelte/animate'
  import { slotsOf } from '../layout'
  import { glide, pop } from '../motion'
  import { store, type WorkTab } from '../store.svelte'
  import Icon from './Icon.svelte'
  import Panes from './Panes.svelte'
  let editing = $state(''), over = $state('')

  const sessions = (t: WorkTab) => { const v = store.view(t); return slotsOf(v.tree).flatMap((i) => { const c = v.cells[i], s = c?.kind === 'session' ? store.get(c.id) : undefined; return s ? [s] : [] }) }
  const carries = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t.startsWith('application/x-'))
  /** A pane, session or dashboard dropped on a tab moves there. A tab dropped on a tab takes its place. */
  function drop(e: DragEvent, id: string | null) {
    over = ''
    const get = (t: string) => e.dataTransfer?.getData(`application/x-${t}`) ?? ''
    if (!carries(e)) return
    e.preventDefault()
    if (get('tab')) { if (id) store.reorderTab(get('tab'), id) }
    else if (get('cell')) store.sendTo(id, JSON.parse(get('cell')))
    else if (get('pane')) store.sendTo(id, Number(get('pane')))
  }
  /** Runs once, when the box loses the focus. By then its tab may be gone, so nothing from the list is read. */
  function done(e: Event) { const id = editing; editing = ''; if (id) store.renameTab(id, (e.currentTarget as HTMLInputElement).value.trim()) }
  const focus = (el: HTMLInputElement) => { el.focus(); el.select() }
</script>

<nav class="scroll" aria-label="Tabs">
  {#each store.tabs as t (t.id)}
    {const list = $derived(sessions(t))}
    {const wait = $derived(list.some((s) => s.status === 'waiting'))}
    {const fresh = $derived(t.id !== store.tab && list.some((s) => store.noticesFor(s.id).length))}
    <div class={['tab', { on: t.id === store.tab, over: over === t.id }]} role="group" aria-label={store.tabTitle(t)} animate:flip={glide()} in:pop={{ y: 0 }} draggable={editing !== t.id}
      ondragstart={(e) => e.dataTransfer?.setData('application/x-tab', t.id)} ondragover={(e) => { if (carries(e)) { e.preventDefault(); over = t.id } }} ondragleave={() => (over = '')} ondrop={(e) => drop(e, t.id)}>
      {#if editing === t.id}
        <input aria-label="Tab name" placeholder={store.tabTitle({ ...t, name: '' })} value={t.name} {@attach focus} onblur={done} onkeydown={(e) => { if (e.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.stopPropagation(); editing = '' } }} />
      {:else}
        <button class="name" aria-current={t.id === store.tab} title="Double-click to name this tab" onclick={() => store.goTab(t.id)} ondblclick={() => (editing = t.id)} onauxclick={(e) => { if (e.button === 1) store.closeTab(t.id) }}>
          {#if wait}<i class="dot wait" role="img" aria-label="Needs you"></i>{:else if list.some((s) => s.status === 'running')}<Panes />{:else if fresh}<i class="dot" role="img" aria-label="Something new"></i>{/if}<span>{store.tabTitle(t)}</span></button>
        {#if store.tabs.length > 1}<button class="shut" aria-label="Close tab {store.tabTitle(t)}" title="Close tab. Its sessions keep running." onclick={() => store.closeTab(t.id)}><Icon name="close" /></button>{/if}
      {/if}
    </div>
  {/each}
  <button class={['icon', { over: over === '+' }]} aria-label="New tab" title="New tab (Ctrl T). Drop a pane here to give it a tab of its own." onclick={() => store.addTab()}
    ondragover={(e) => { if (carries(e)) { e.preventDefault(); over = '+' } }} ondragleave={() => (over = '')} ondrop={(e) => drop(e, null)}><Icon name="plus" /></button>
</nav>

<style>
  nav { display: flex; align-items: center; gap: 3px; flex: none; height: 36px; padding: 0 8px; border-top: 1px solid var(--line); background: var(--soft); overflow-x: auto; scrollbar-width: none; }
  .tab { position: relative; display: flex; align-items: center; flex: 0 1 220px; min-width: 84px; height: 28px; border-radius: 7px; font-size: 13.5px; color: var(--dim); transition: background .12s, color .12s; }
  .tab:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); } .on, .on:hover { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line); } .on { font-weight: 620; }
  .over { box-shadow: 0 0 0 2px var(--accent) !important; }
  .name { flex: 1; display: flex; align-items: center; gap: 7px; height: 100%; padding: 0 10px; } .name span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .shut { display: grid; place-items: center; width: 20px; height: 20px; margin-right: 5px; border-radius: 5px; opacity: 0; flex: none; } .shut :global(svg) { width: 11px; height: 11px; } .tab:hover .shut, .on .shut, .shut:focus-visible { opacity: .75; } .shut:hover { background: color-mix(in srgb, var(--ink) 12%, transparent); opacity: 1; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); flex: none; } .wait { background: var(--wait); }
  input { flex: 1; width: 100%; height: 100%; padding: 0 10px; border: 0; border-radius: 7px; background: var(--panel); font-size: 13.5px; outline: 2px solid var(--accent); }
  .icon { width: 26px; height: 26px; }
</style>
