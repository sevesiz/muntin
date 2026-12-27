<!-- Tabs, each with its own layout. At rest they are a row of short bars. The list comes down when the pointer rests there. -->
<script lang="ts">
  import { keys } from '../system'
  import { flip } from 'svelte/animate'
  import { slotsOf } from '../layout'
  import { glide, pop } from '../motion'
  import { untrack } from 'svelte'
  import { prefs } from '../settings.svelte'
  import { store, type WorkTab } from '../store.svelte'
  import Icon from './Icon.svelte'
  import Menu from './Menu.svelte'
  import Panes from './Panes.svelte'
  import TabLook from './TabLook.svelte'
  let editing = $state(''), over = $state(''), near = $state(false)
  let menu = $state<{ id: string; x: number; y: number }>()
  const picked = $derived(menu && store.tabs.find((t) => t.id === menu!.id))
  function rightClick(e: MouseEvent, id: string) { if (editing) return; e.preventDefault(); e.stopPropagation(); shut(); menu = { id, x: e.clientX, y: e.clientY } }
  let timer: ReturnType<typeof setTimeout> | undefined, looking: ReturnType<typeof setTimeout> | undefined
  let strip = $state<HTMLElement>(), at = $state(0)
  /** The first preview takes a moment. After that, moving along the tabs shows the others at once. */
  function look(e: PointerEvent, id: string) {
    clearTimeout(looking)
    if (e.pointerType !== 'mouse' || e.buttons || !prefs.tabLook || editing || menu) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), x = r.left + r.width / 2 - strip!.getBoundingClientRect().left
    const show = () => { store.look = id === store.tab ? '' : id; at = x }
    if (store.look) show(); else looking = setTimeout(show, 160)
  }
  const shut = () => { clearTimeout(looking); store.look = '' }
  $effect(() => { if (!near) shut() })
  const fixed = $derived(prefs.tabBar === 'always')
  const down = $derived(fixed || near || !!editing || !!over || !!menu)
  const seen = $derived(store.look && down && near ? store.tabs.find((t) => t.id === store.look) : undefined)
  /** A short wait on the way in, so passing by on the way to a button above doesn't open it. */
  function reach(on: boolean, wait = on ? 110 : 260) { clearTimeout(timer); timer = setTimeout(() => (near = on), wait) }
  // Switching by keyboard shows for a moment where you are.
  let was = untrack(() => store.tab)
  $effect(() => { if (store.tab === was) return; was = store.tab; untrack(() => { near = true; reach(false, 1300) }) })
  $effect(() => () => { clearTimeout(timer); shut() })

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

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['strip', { fixed, down }]} bind:this={strip} onpointerenter={() => reach(true)} onpointerleave={() => reach(false)} ondragenter={(e) => { if (carries(e)) reach(true, 0) }} ondragleave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) reach(false) }} ondragover={(e) => { if (carries(e)) reach(true, 0) }} onfocusin={() => reach(true, 0)} onfocusout={() => reach(false)}>
{#if !fixed}<div class="marks" aria-hidden="true">{#each store.tabs as t (t.id)}{const list = $derived(sessions(t))}<i class={{ on: t.id === store.tab, wait: list.some((s) => s.status === 'waiting'), fresh: t.id !== store.tab && list.some((s) => store.noticesFor(s.id).length) }}></i>{/each}</div>{/if}
<nav class="scroll" aria-label="Tabs">
  {#each store.tabs as t, i (t.id)}
    {const list = $derived(sessions(t))}
    {const wait = $derived(list.some((s) => s.status === 'waiting'))}
    {const fresh = $derived(t.id !== store.tab && list.some((s) => store.noticesFor(s.id).length))}
    {const n = $derived(i < 8 ? i + 1 : i === store.tabs.length - 1 ? 9 : 0)}
    <div class={['tab', { on: t.id === store.tab, over: over === t.id }]} role="group" aria-label={store.tabTitle(t)} animate:flip={glide()} in:pop={{ y: 0 }} draggable={editing !== t.id} onpointerenter={(e) => look(e, t.id)} onpointerdown={shut} oncontextmenu={(e) => rightClick(e, t.id)}
      ondragstart={(e) => e.dataTransfer?.setData('application/x-tab', t.id)} ondragover={(e) => { if (carries(e)) { e.preventDefault(); over = t.id } }} ondragleave={() => (over = '')} ondrop={(e) => drop(e, t.id)}>
      {#if editing === t.id}
        <input aria-label="Tab name" placeholder={store.tabTitle({ ...t, name: '' })} value={t.name} {@attach focus} onblur={done} onkeydown={(e) => { if (e.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.stopPropagation(); editing = '' } }} />
      {:else}
        <button class="name" aria-current={t.id === store.tab} title="{n && store.tabs.length > 1 ? `${keys(`Ctrl ${n}`)} goes here, ${keys('Ctrl Tab')} to the next tab. ` : ''}Double-click or right-click to name this tab" onclick={() => store.goTab(t.id)} ondblclick={() => (editing = t.id)} onauxclick={(e) => { if (e.button === 1) store.closeTab(t.id) }}>
          {#if wait}<i class="dot wait" role="img" aria-label="Needs you"></i>{:else if list.some((s) => s.status === 'running')}<Panes />{:else if fresh}<i class="dot" role="img" aria-label="Something new"></i>{/if}<span>{store.tabTitle(t)}</span>{#if n && store.tabs.length > 1}<kbd aria-hidden="true">{n}</kbd>{/if}</button>
        {#if store.tabs.length > 1}<button class="shut" aria-label="Close tab {store.tabTitle(t)}" title="Close tab. Its sessions keep running, and {keys('Ctrl Shift T')} brings it back." onclick={() => store.closeTab(t.id)}><Icon name="close" /></button>{/if}
      {/if}
    </div>
  {/each}
  <button class={['icon', { over: over === '+' }]} aria-label="New tab" title="New tab ({keys('Ctrl T')}). Drop a pane here to give it a tab of its own." onclick={() => store.addTab()}
    ondragover={(e) => { if (carries(e)) { e.preventDefault(); over = '+' } }} ondragleave={() => (over = '')} ondrop={(e) => drop(e, null)}><Icon name="plus" /></button>
</nav>
{#if menu && picked}{const t = $derived(picked)}{#key menu}<Menu label="Tab" at={menu} onclose={() => (menu = undefined)} items={[
  { label: 'Rename tab', run: () => (editing = t.id) }, ...(t.name ? [{ label: 'Use the session’s name', run: () => store.renameTab(t.id, '') }] : []), ...(store.tabs.length > 1 ? [null, { label: 'Close tab', run: () => store.closeTab(t.id) }] : [])]} />{/key}{/if}
{#if seen}<TabLook tab={seen} x={at} y={fixed ? 36 : 42} onpick={(slot) => { const id = store.look; shut(); store.goTab(id); store.at = slot }} />{/if}
</div>

<style>
  .strip { position: relative; z-index: 14; flex: none; height: 11px; }
  .marks { display: flex; justify-content: center; align-items: center; gap: 5px; height: 100%; padding-bottom: 4px; transition: opacity .12s; } .down .marks { opacity: 0; }
  .marks i { width: 16px; height: 3px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 20%, transparent); transition: width .2s cubic-bezier(.2,.8,.2,1), background .2s; } .marks .fresh { background: var(--accent); } .marks .on { width: 30px; background: var(--dim); } .marks .wait { background: var(--wait); }
  nav { position: absolute; top: 0; left: 50%; max-width: min(1000px, 92vw); display: flex; align-items: center; gap: 3px; height: 42px; padding: 0 7px; border: 1px solid var(--line); border-radius: 11px; background: var(--soft); box-shadow: 0 14px 36px rgb(0 0 0 / .2); overflow-x: auto; scrollbar-width: none; opacity: 0; pointer-events: none; transform: translate(-50%, -10px); transition: opacity .13s, transform .18s cubic-bezier(.2,.8,.2,1); }
  .down nav { opacity: 1; pointer-events: auto; transform: translate(-50%, 0); }
  .fixed { height: 36px; } .fixed nav { left: 0; right: 0; max-width: none; height: 36px; justify-content: safe center; border-width: 1px 0 0; border-radius: 0; box-shadow: none; transform: none; }
  .tab { position: relative; display: flex; align-items: center; flex: 0 1 220px; width: 190px; min-width: 84px; height: 28px; border-radius: 7px; font-size: 13.5px; color: var(--dim); transition: background .12s, color .12s; }
  .tab:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); } .on, .on:hover { background: var(--bg); color: var(--ink); box-shadow: 0 0 0 1px var(--line); } .on { font-weight: 620; }
  .over { box-shadow: 0 0 0 2px var(--accent) !important; }
  .name { flex: 1; display: flex; align-items: center; gap: 7px; height: 100%; padding: 0 10px; } .name span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .name kbd { margin-left: auto; font: 11.5px var(--mono); opacity: .65; }
  .shut { display: grid; place-items: center; width: 20px; height: 20px; margin-right: 5px; border-radius: 5px; opacity: 0; flex: none; } .shut :global(svg) { width: 11px; height: 11px; } .tab:hover .shut, .on .shut, .shut:focus-visible { opacity: .75; } .shut:hover { background: color-mix(in srgb, var(--ink) 12%, transparent); opacity: 1; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); flex: none; } .wait { background: var(--wait); }
  input { flex: 1; width: 100%; height: 100%; padding: 0 10px; border: 0; border-radius: 7px; background: var(--panel); font-size: 13.5px; outline: 2px solid var(--accent); }
  .icon { width: 26px; height: 26px; }
</style>
