<!-- A strip of icons and the tab that is open beside it. Any dashboard can be dragged from here into the layout. -->
<script lang="ts">
  import { keys } from '../system'
  import { MediaQuery } from 'svelte/reactivity'
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { monitorKinds, monitorLabel, type Cell, type SideTab } from '../types'
  import { newManager, openManager } from '../manager.svelte'
  import Chat from './Chat.svelte'
  import Icon, { tabIcon } from './Icon.svelte'
  import Monitor from './Monitor.svelte'
  import Open from './Open.svelte'
  import Room from './Room.svelte'
  import SessionMenu from './SessionMenu.svelte'

  const tabs = ['open', 'chat', ...monitorKinds] as const
  const label = (t: SideTab) => (t === 'open' ? 'Open now' : t === 'chat' ? 'Questions and answers' : t === 'manager' ? 'Manager' : monitorLabel[t])
  const board = (t: SideTab): t is Exclude<SideTab, 'open' | 'chat' | 'manager'> => t !== 'open' && t !== 'chat' && t !== 'manager'
  const count = $derived<Partial<Record<SideTab, number>>>({ activity: store.unread, overview: store.sessions.filter((s) => s.status === 'waiting').length })
  /** In a narrow window the tab lies over the panes, so it opens only when asked. */
  const narrow = new MediaQuery('max-width: 820px')
  let asked = $state(false)
  const tab = $derived(prefs.side && (!narrow.current || asked) ? prefs.side : null)
  const m = $derived(store.get(prefs.manager))
  const news = $derived(m ? store.noticesFor(m.id).length : 0)
  $effect(() => { store.room = tab === 'manager'; return () => (store.room = false) })
  // Something else opened the chat.
  $effect(() => { if (store.toRoom) { asked = true; const t = setTimeout(() => (store.toRoom = false), 100); return () => clearTimeout(t) } })
  function choose(t: SideTab) { const close = tab === t; asked = !close; prefs.side = close ? '' : t; savePrefs() }
  const cell = $derived<Extract<Cell, { kind: 'monitor' }> | null>(tab && board(tab) ? { kind: 'monitor', view: tab } : null)

  function resize(e: PointerEvent) {
    if (e.button) return
    e.preventDefault()
    const line = e.currentTarget as HTMLElement, from = prefs.sideWidth, x = e.clientX, sign = prefs.rail === 'right' ? -1 : 1
    line.setPointerCapture(e.pointerId)
    const move = (e: PointerEvent) => { prefs.sideWidth = Math.round(Math.max(220, Math.min(560, from + (e.clientX - x) * sign))) }
    line.addEventListener('pointermove', move)
    line.addEventListener('lostpointercapture', () => { line.removeEventListener('pointermove', move); savePrefs() }, { once: true })
  }
</script>

<div class={['side', prefs.rail]}>
  <nav aria-label="Side bar">
    {#each tabs as t (t)}
      <button class={{ on: tab === t }} aria-label={count[t] ? `${label(t)}, ${count[t]}` : label(t)} title={!board(t) ? label(t) : `${label(t)}. Drag it out to show it as a pane.`} aria-pressed={tab === t}
        draggable={board(t)} ondragstart={(e) => { if (board(t)) e.dataTransfer?.setData('application/x-cell', JSON.stringify({ kind: 'monitor', view: t })) }} onclick={() => choose(t)}>
        <Icon name={tabIcon[t]} />{#if count[t]}<i class={{ wait: t === 'overview' }}>{count[t]}</i>{/if}
      </button>
    {/each}
    <button class={{ on: tab === 'manager' }} aria-label={news ? `Manager, ${news}` : 'Manager'} aria-pressed={tab === 'manager'} title="Manager ({keys('Ctrl M')}). One conversation for all your sessions." onclick={() => (tab === 'manager' ? choose('manager') : openManager())}><Icon name="manager" />{#if m?.status === 'waiting'}<i class="wait">!</i>{:else if news}<i>{news}</i>{/if}</button>
    <span></span>
    <button aria-label="Settings" title="Settings" onclick={() => (store.settings = '')}><Icon name="gear" /></button>
  </nav>
  {#if tab}
    <section aria-label={label(tab)} style:width="{prefs.sideWidth}px">
      <header><h2>{label(tab)}</h2>
        {#if tab === 'manager' && m}<button class="icon" aria-label="What it tells you about" title="What it tells you about" onclick={() => (store.settings = 'manager')}><Icon name="bell" /></button><button class="icon" aria-label="Fresh manager" title="Fresh manager. Its successor sees the list of sessions and work, but not this conversation." onclick={() => newManager()}><Icon name="plus" /></button><button class="icon" aria-label="Show the manager as a pane" title="Show as a pane" onclick={() => { choose('manager'); store.beside({ kind: 'session', id: m.id }) }}><Icon name="panes" /></button><SessionMenu s={m} />{/if}
        {#if cell}<button class="icon" aria-label="Show {label(tab)} as a pane" title="Show as a pane" onclick={() => store.beside({ ...cell })}><Icon name="panes" /></button>{/if}
        <button class="icon" aria-label="Close side bar" title="Close" onclick={() => choose(tab)}><Icon name="close" /></button></header>
      {#if cell}<Monitor {cell} />{:else if tab === 'chat'}<Chat />{:else if tab === 'manager'}<Room />{:else}<Open />{/if}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="edge" onpointerdown={resize}></div>
    </section>
  {/if}
</div>

<style>
  .side { display: flex; flex: none; border-top: 1px solid var(--line); position: relative; } .right { flex-direction: row-reverse; order: 1; }
  nav { width: 44px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 0; border-right: 1px solid var(--line); } .right nav { border: 0; border-left: 1px solid var(--line); }
  nav span { flex: 1; }
  nav button { position: relative; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 7px; color: var(--dim); transition: background .12s, color .12s, scale .12s; flex: none; } nav button:hover { background: var(--soft); color: var(--ink); } nav button:active { scale: .94; } nav .on, nav .on:hover { background: var(--soft); color: var(--accent); }
  i { position: absolute; top: 0; right: -2px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font: 700 11px/16px var(--font); background: var(--accent); color: var(--accent-ink); text-align: center; } .wait { background: var(--wait); color: var(--panel); }
  section { position: relative; display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); background: var(--bg); transition: opacity .15s, translate .2s cubic-bezier(.2,.8,.2,1); @starting-style { opacity: 0; translate: -10px 0; } } .right section { border: 0; border-left: 1px solid var(--line); @starting-style { translate: 10px 0; } }
  header { display: flex; align-items: center; gap: 2px; padding: 6px 6px 2px 16px; flex: none; } h2 { flex: 1; margin: 0; font-size: 14.5px; font-weight: 680; }
  .edge { position: absolute; top: 0; bottom: 0; right: -4px; width: 8px; z-index: 4; cursor: col-resize; touch-action: none; } .right .edge { right: auto; left: -4px; } .edge:hover { background: linear-gradient(var(--accent), var(--accent)) center / 2px no-repeat; }
  @media (max-width: 820px) { section { position: absolute; top: 0; bottom: 0; left: 44px; z-index: 13; max-width: calc(100vw - 60px); box-shadow: 12px 0 30px rgb(0 0 0 / .18); } .right section { left: auto; right: 44px; box-shadow: -12px 0 30px rgb(0 0 0 / .18); } }
</style>
