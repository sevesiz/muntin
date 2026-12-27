<!-- Muntin on the phone: the sessions of one computer at a glance, and each to read. -->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import Icon from '../lib/ui/Icon.svelte'
  import Mark from '../lib/ui/Mark.svelte'
  import { themeStyle, type ThemeName } from '../lib/themes'
  import File from './File.svelte'
  import Home from './Home.svelte'
  import Pair from './Pair.svelte'
  import Talk from './Talk.svelte'
  import { link } from './link.svelte'
  const demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo')
  let ready = $state(!demo)
  if (demo) void import('./demo').then(() => (ready = true))
  const dark = new MediaQuery('prefers-color-scheme: dark')
  const theme = $derived(dark.current ? 'dark' : 'light')
  const o = $derived(link.overview), spot = $derived(link.spot)
  const needs = $derived(o?.rows.filter((r) => r.state === 'needs').length ?? 0)
  // The keyboard covers a page on an iPhone instead of making it smaller, so what is left is measured.
  let height = $state(0)
  $effect(() => {
    const v = window.visualViewport
    if (!v) return
    const fit = () => { height = v.scale === 1 && innerHeight - v.height > 80 ? v.height : 0; if (height) scrollTo(0, 0) }
    v.addEventListener('resize', fit)
    return () => v.removeEventListener('resize', fit)
  })
  $effect(() => { document.title = needs ? `(${needs}) Muntin` : 'Muntin' })
</script>

<div class="app phone" data-theme={theme} style="{themeStyle((o?.palette ?? 'muntin') as ThemeName, theme)};--font:'Hanken Grotesk Variable', var(--kr);--text:16px{height ? `;height:${height}px` : ''}">
  {#if link.code || link.state === 'new'}<Pair />
  {:else if !o || !ready}<div class="wait"><Mark size={40} busy={link.state !== 'lost'} /><p>{link.state === 'lost' ? 'The computer doesn’t answer. Muntin has to be open there, and Tailscale on here and there.' : 'Connecting'}</p></div>
  {:else}
    {#if link.state === 'lost'}<p class="lost" role="status">No connection. This is how it was.</p>{/if}
    {#if spot.at === 'file'}{#key link.spot}<File {...spot} />{/key}
    {:else if spot.at === 'session'}{#key spot.id}<Talk id={spot.id} />{/key}
    {:else}
      {#if spot.at === 'manager'}
        {#if o.manager}<Talk id={o.manager} manager />{:else}<div class="wait"><p>No session has the manager role. Give it to one on the computer.</p></div>{/if}
      {:else}<Home {o} />{/if}
      <nav aria-label="Main">
        <a href="#home=1" aria-current={spot.at === 'home' ? 'page' : undefined}><Icon name="grid" />Overview{#if needs && spot.at !== 'home'}<b>{needs}</b>{/if}</a>
        <a href="#manager=1" aria-current={spot.at === 'manager' ? 'page' : undefined}><Icon name="manager" />Manager</a>
      </nav>
    {/if}
  {/if}
  {#if link.said}<p class="said" role="status">{link.said}</p>{/if}
</div>

<style>
  .phone { font-size: 16px; line-height: 1.45; height: 100dvh; padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
  .wait { flex: 1; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 30px; text-align: center; color: var(--dim); } .wait p { margin: 0; max-width: 32ch; }
  .lost { margin: 0; padding: 8px 18px; background: var(--soft); color: var(--dim); font-size: 14px; text-align: center; }
  nav { flex: none; display: grid; grid-template-columns: 1fr 1fr; padding: 4px 18px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--bg); }
  nav a { min-height: 50px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 15.5px; font-weight: 600; color: var(--dim); text-decoration: none; } nav a[aria-current] { color: var(--accent); }
  nav b { min-width: 22px; padding: 0 6px; border-radius: 11px; background: var(--wait); color: var(--bg); font-size: 13.5px; line-height: 22px; text-align: center; }
  .said { position: fixed; left: 50%; bottom: 90px; translate: -50%; margin: 0; padding: 8px 16px; border-radius: 20px; background: var(--ink); color: var(--bg); font-size: 14.5px; }
</style>
