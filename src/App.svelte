<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import { prefs } from './lib/settings.svelte'
  import { layouts, store, type LayoutName } from './lib/store.svelte'
  import { fonts, themeStyle } from './lib/themes'
  import Compare from './lib/ui/Compare.svelte'
  import SessionPanel from './lib/ui/SessionPanel.svelte'
  import SelectionMenu from './lib/ui/SelectionMenu.svelte'
  import Mcp from './lib/ui/Mcp.svelte'
  import Rewind from './lib/ui/Rewind.svelte'
  import Settings from './lib/ui/Settings.svelte'
  import Switcher from './lib/ui/Switcher.svelte'
  import Page from './Page.svelte'

  const url = new URLSearchParams(location.search)
  const asked = url.get('layout')
  const live = '__TAURI_INTERNALS__' in window
  if (live) void import('./lib/live.svelte').then((m) => m.connect())
  if (asked && asked in layouts) store.setLayout(asked as LayoutName)
  if (!live && url.has('start')) store.start = { folder: '~/dev/atlas-api' }
  const dark = new MediaQuery('prefers-color-scheme: dark')
  const theme = $derived((url.get('theme') ?? (prefs.theme === 'system' ? (dark.current ? 'dark' : 'light') : prefs.theme)) as 'light' | 'dark')

  /** The browser engine's own menu offers things like sharing or saving the page. It stays only where it can copy or paste. */
  function menu(e: MouseEvent) {
    if (live && !getSelection()?.toString() && !(e.target as Element).closest('input, textarea, .cm-editor, .xterm')) e.preventDefault()
  }
  const stay = (e: DragEvent) => { if (!e.defaultPrevented && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none' } }
  function key(e: KeyboardEvent) {
    // Reloading or printing the page makes no sense in an app.
    if (live && (e.key === 'F5' || (e.ctrlKey && !e.altKey && ['r', 'p', 'u', 'g'].includes(e.key.toLowerCase())))) e.preventDefault()
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
      // One layer at a time, topmost first.
      if (store.panel) store.panel = null
      else if (store.menu) store.menu = null
      else if (store.compare) store.compare = null
      else if (store.switcher) store.switcher = null
      else if (store.settings !== null) store.settings = null
      else if (store.verify) store.verify = null
      else if (store.peek) store.closePeek()
      else if (store.log) store.log = false
      else store.start = null
    }
    if (!e.ctrlKey || e.altKey) return
    const inTerminal = (e.target as Element).closest?.('.xterm')
    if (e.key === 'Tab') { e.preventDefault(); store.stepTab(e.shiftKey ? -1 : 1) }
    else if (e.key === 't' && !inTerminal) { e.preventDefault(); store.addTab() }
    else if (e.key === 'k') { e.preventDefault(); store.switcher = 'replace' }
    else if (e.key === '\\') { e.preventDefault(); store.switcher = 'split' }
    else if (e.key === ',') { e.preventDefault(); store.settings = '' }
    else if (e.key === '`') { e.preventDefault(); store.toggleTerminal() }
    else if (e.key === 'e' && store.current) { e.preventDefault(); store.openFile(store.current.folder) }
    else if (e.key === 'D' && store.current) { e.preventDefault(); store.openChanges(store.current.folder) }
  }
  const settingsOpen = $derived(store.settings !== null)
</script>

<!-- A file dropped beside a message box must not replace the app with that file. -->
<svelte:window onkeydown={key} oncontextmenu={menu} ondragover={stay} ondrop={stay} />

<div class="frame">
  <!-- Review bar: only in the browser preview. -->
  {#if !live && !url.has('bare')}
    <div class="review"><span>Preview with sample data</span><button onclick={() => store.simulate()}>Simulate an event</button></div>
  {/if}
  <div class="stage"><div class={['app', { still: prefs.motion === 'off' }]} data-theme={theme} style="{themeStyle(prefs.palette, theme)};--font:{(fonts[prefs.font] ?? fonts.hanken).css};--text:{prefs.textSize}px">
    <Page />
    <SelectionMenu />
    <!-- Keyed, so that one opened again while it is still leaving starts afresh. -->
    {#if store.switcher}{#key store.switcher && {}}<Switcher />{/key}{/if}
    {#if settingsOpen}{#key settingsOpen && {}}<Settings />{/key}{/if}
    {#if store.menu}{#key store.menu}{#if store.menu?.what === 'mcp'}<Mcp />{:else}<Rewind />{/if}{/key}{/if}
    {#if store.compare}{#key store.compare}<Compare />{/key}{/if}
    {#if store.panel}{#key store.panel}<SessionPanel at={store.panel} />{/key}{/if}
  </div></div>
</div>

<style>
  .frame { height: 100%; display: flex; flex-direction: column; }
  .stage { flex: 1; min-height: 0; position: relative; }
  .review { display: flex; justify-content: space-between; align-items: center; padding: 4px 12px; background: #000; color: #bbb; font: 13px/1.4 system-ui, sans-serif; }
  .review button { padding: 5px 12px; border-radius: 5px; background: #333; color: #fff; }
</style>
