<script lang="ts">
  import { keys, mac } from './lib/system'
  import { store } from './lib/store.svelte'
  import { prefs } from './lib/settings.svelte'
  import { side } from './lib/motion'
  import type { Cell } from './lib/types'
  import Badges from './lib/ui/Badges.svelte'
  import Icon from './lib/ui/Icon.svelte'
  import LayoutPicker from './lib/ui/LayoutPicker.svelte'
  import Log from './lib/ui/Log.svelte'
  import Grid from './lib/ui/Grid.svelte'
  import Mark from './lib/ui/Mark.svelte'
  import Peek from './lib/ui/Peek.svelte'
  import Setup from './lib/ui/Setup.svelte'
  import SessionMenu from './lib/ui/SessionMenu.svelte'
  import { over, told, type Limit } from './lib/limits'
  import { time } from './lib/limits.svelte'
  import Side from './lib/ui/Side.svelte'
  import Start from './lib/ui/Start.svelte'
  import Tabs from './lib/ui/Tabs.svelte'
  import Toasts from './lib/ui/Toasts.svelte'
  import Update from './lib/ui/Update.svelte'
  import Verify from './lib/ui/Verify.svelte'
  import WindowButtons from './lib/ui/WindowButtons.svelte'
  /** The limit you would reach first. */
  const tight = $derived(store.limits.filter((l) => !over(l, time.now) && (l.agent === 'claude' || store.codex.on)).reduce<Limit | undefined>((a, b) => (a && a.used >= b.used ? a : b), undefined))
  /** Nothing is current while the start screen covers the panes. */
  const current = $derived(store.start ? undefined : store.current)
  /** With one session on screen, the window carries its name. */
  const only = $derived(!store.start && store.slots.length === 1 ? store.current : undefined)
  const atWork = (cells: (Cell | null)[]) => new Set(cells.flatMap((c) => (c?.kind === 'session' && store.get(c.id)?.status === 'running' ? [c.id] : []))).size
  const here = $derived(atWork(store.cells))
  const everywhere = $derived(atWork(store.allTabs().flatMap((t) => t.cells)))
  /** The side bar holds what the buttons at the top right do without it. */
  const rail = $derived(prefs.rail !== 'off' && !store.start)
  let pointer = { x: -1, y: -1 }
  let closedAt = $state<{ x: number; y: number; keys?: boolean } | null>(null)
</script>

<svelte:window onpointermovecapture={(e) => (pointer = { x: e.clientX, y: e.clientY })} />
<header class={{ mac }} data-tauri-drag-region>
  <div class="end" data-tauri-drag-region><Mark size={20} busy={store.sessions.some((s) => s.status === 'running')} wait={store.sessions.some((s) => s.status === 'waiting')} />
  {#if only}<button class="where" title="Change the session" onclick={() => (store.switcher = 'replace')} oncontextmenu={(e) => { if (!only.parent) store.openPanel(e, only.id) }}><b>{only.title}</b><span>{only.folder}</span></button><Badges session={only.id} />
  {:else}<b class="brand" data-tauri-drag-region>Muntin</b>{/if}</div>
  <div class="mid" data-tauri-drag-region><button class="count" title="All sessions" onclick={() => (store.switcher = 'replace')}><span>This tab <b class={{ on: here }}>{here} working</b></span><span>All tabs <b class={{ on: everywhere }}>{everywhere} working</b></span><kbd>{keys('Ctrl K')}</kbd></button></div>
  <div class="end right" data-tauri-drag-region>
  {#if store.needy.length}<button class="count needs" title="Go to the one that has waited longest" onclick={() => store.nextNeedy()}><b>{store.needy.length === 1 ? '1 needs you' : `${store.needy.length} need you`}</b><kbd>{keys('Ctrl J')}</kbd></button>{/if}
  <Update />
  {#if tight}<button class={['use', { high: tight.used >= 80 }]} title={told(tight, time.now) || 'Usage limits'} onclick={() => store.openMonitor('usage')}>{tight.agent === 'codex' ? 'Codex ' : ''}{(tight.agent === 'codex' ? tight.name.replace(/^W/, 'w') : tight.name).replace(' limit', '')} {Math.round(tight.used)}%</button>{/if}
  <button class="icon" aria-label="Terminal" title="Terminal ({keys('Ctrl `')})" aria-pressed={!!store.raw[current?.id ?? '']} disabled={!current || !!current.agent} onclick={() => store.toggleTerminal()}><Icon name="terminal" /></button>
  {#if current}<SessionMenu s={current} />{/if}
  {#if !rail}<button class="icon" aria-label="All sessions" title="All sessions" onclick={() => store.openMonitor('overview')}><Icon name="overview" /></button>{/if}
  <LayoutPicker />
  {#if !rail}
    <button class="icon bell" aria-label="Activity log, {store.unread} unread" title="Activity log" aria-expanded={store.log} onclick={() => (store.log = !store.log)}>{#key store.unread}<span class={{ ring: store.unread }}><Icon name="bell" /></span>{#if store.unread}<i>{store.unread}</i>{/if}{/key}</button>
    <button class="icon" aria-label="Settings" title="Settings" onclick={() => (store.settings = '')}><Icon name="gear" /></button>
  {/if}
  {#if !mac}<WindowButtons />{/if}
  </div>
</header>
<Setup />
{#if !store.start}<Tabs />{/if}

<div class="work">
{#if rail}<Side />{/if}
<main>
  <Grid hover={closedAt} inert={!!store.peek || !!store.start} />
  {#if store.start}<Start />{/if}
  {#if store.verify && !store.peek}<aside transition:side><Verify /></aside>{/if}
  {#if store.log}<aside class="logs" transition:side><div class="lh"><b>Activity log</b><button class="icon" aria-label="Close activity log" onclick={() => (store.log = false)}><Icon name="close" /></button></div><Log /></aside>{/if}
  <Toasts />
</main>
<!-- Over the side bar too, so it stands in the middle of the window. -->
<!-- Keyed, so that one opened while another is still leaving starts afresh and takes the focus. -->
{#if store.peek}{#key store.peek}<Peek peek={store.peek} onclosed={(p) => (closedAt = p ?? { ...pointer, keys: true })} />{/key}{/if}
</div>

<style>
  /* Equal ends keep the counts in the middle of the window. They also leave empty space for moving it. */
  header { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(max-content, 1fr); align-items: center; gap: 10px; height: 42px; flex: none; }
  .end { display: flex; align-items: center; gap: 2px; height: 100%; padding-left: 14px; } .right { justify-content: flex-end; padding: 0; }
  /* macOS draws its own three buttons there. */
  .mac .end:first-child { padding-left: 84px; } .mac .right { padding-right: 8px; }
  .mid { display: flex; align-items: center; gap: 4px; height: 100%; }
  .where { flex: 0 1 auto; display: flex; align-items: center; gap: 10px; padding: 0 10px; height: 30px; border-radius: 6px; text-align: left; font-size: 14px; overflow: hidden; }
  .end:first-child { gap: 6px; min-width: 0; } .end > :global(svg) { flex: none; } .brand { font-size: 14px; font-weight: 650; padding: 0 10px; }
  .count { display: flex; align-items: center; gap: 16px; padding: 0 10px; height: 30px; border-radius: 6px; font-size: 13.5px; color: var(--dim); white-space: nowrap; font-variant-numeric: tabular-nums; } .count:hover { background: var(--soft); } .count b { font-weight: 550; } .count .on { color: var(--ink); font-weight: 650; } .count kbd { margin: 0; color: var(--dim); }
  .needs { margin-right: auto; } .count.needs b { color: var(--wait); font-weight: 650; }
  .where { min-width: 0; } .where b { font-weight: 650; } .where b, .where span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .where span { color: var(--dim); }
  .where:hover { background: var(--soft); }
  .use { font-size: 13.5px; color: var(--dim); padding: 0 10px; height: 30px; border-radius: 6px; white-space: nowrap; font-variant-numeric: tabular-nums; } .use:hover { background: var(--soft); color: var(--ink); } .use { transition: background .12s, color .3s; } .high { color: var(--wait); font-weight: 650; }
  .bell { position: relative; } .bell i { position: absolute; top: 0; right: -1px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font: 700 11px/16px var(--font); background: var(--accent); color: var(--accent-ink); text-align: center; transition: scale .3s cubic-bezier(.3,1.8,.5,1); @starting-style { scale: .4; } }
  .ring { transform-origin: 50% 10%; animation: ring .5s ease-out; } @keyframes ring { 20% { rotate: 14deg; } 45% { rotate: -11deg; } 70% { rotate: 6deg; } }
  .work { position: relative; flex: 1; min-height: 0; display: flex; }
  main { flex: 1; min-width: 0; min-height: 0; display: flex; position: relative; }
  aside { width: 370px; flex: none; border-left: 1px solid var(--line); background: var(--panel); }
  .logs { display: flex; flex-direction: column; border-top: 1px solid var(--line); } .lh { display: flex; justify-content: space-between; align-items: center; padding: 8px 8px 0 14px; }
  @media (max-width: 820px) {
    aside { position: absolute; inset: 0 0 0 auto; width: min(370px, 100%); z-index: 12; box-shadow: -10px 0 30px rgb(0 0 0 / .15); }
    .where span, .count kbd, .count span:first-child { display: none; }
  }
</style>
