<!-- One conversation, to read and, where the computer allows it, to reply to. -->
<script lang="ts">
  import { tick } from 'svelte'
  import Icon from '../lib/ui/Icon.svelte'
  import Mark from '../lib/ui/Mark.svelte'
  import { base } from '../lib/types'
  import Composer from './Composer.svelte'
  import Exchange from './Exchange.svelte'
  import Wants from './Wants.svelte'
  import { link } from './link.svelte'
  let { id, manager = false }: { id: string; manager?: boolean } = $props()
  const t = $derived(link.talks[id]), row = $derived(link.overview?.rows.find((r) => r.id === id))
  let el = $state<HTMLElement>(), count = $state(12), problem = $state(''), low = $state(true)
  const get = (earlier = false) => link.read(id, count, earlier).then(() => (problem = ''), (e) => { problem = String(e) })
  // Again whenever the overview says that something changed. The manager isn't in it, so that one is read every few seconds.
  $effect(() => { void row?.v; if (link.state === 'on') void get() })
  $effect(() => { if (!manager) return; const i = setInterval(() => { if (!document.hidden && link.state === 'on') void get() }, 2500); return () => clearInterval(i) })
  // Stays at the end while it grows, unless someone reads further up.
  $effect(() => { if (t && low) void tick().then(() => el?.scrollTo({ top: el.scrollHeight })) })
  async function earlier() {
    const from = el!.scrollHeight - el!.scrollTop
    low = false; count += 12
    await get(true); await tick()
    el!.scrollTop = el!.scrollHeight - from
  }
</script>

<header class={{ manager }}>
  {#if manager}<Mark size={26} busy={t?.live} />{:else}<button class="icon" aria-label="Back" onclick={() => link.back()}><Icon name="left" /></button>{/if}
  <div><h1>{t?.name ?? row?.name ?? 'Session'}</h1>{#if !manager}<p>{base(t?.place ?? row?.place ?? '')}{t?.codex ? ', Codex' : ''}</p>{/if}</div>
</header>
<main bind:this={el} onscroll={() => { if (el) low = el.scrollHeight - el.scrollTop - el.clientHeight < 60 }}>
  {#if problem && !t}<p class="dim">{problem}</p>{:else if !t}<p class="dim">Reading</p>{:else}
    {#if t.more}<button class="btn" onclick={earlier}>Show earlier messages</button>{/if}
    {#each t.list as e, i (e.id)}<Exchange {e} session={id} codex={t.codex} live={t.live && i === t.list.length - 1} />{:else}<p class="dim">Nothing has been said yet.</p>{/each}
    {#each t.queued ?? [] as q}<p class="queued">{q}<small>Sent, not read yet</small></p>{/each}
    {#if t.want}<Wants want={t.want} session={id} codex={t.codex} />{:else if t.live}<p class="live">Working</p>{/if}
  {/if}
</main>
{#if t && !t.want && link.act}<Composer {id} codex={t.codex} busy={t.live} onsent={() => { low = true; void get() }} />{/if}
{#if !low}<button class="down" aria-label="To the end" onclick={() => el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })}><Icon name="down" /></button>{/if}

<style>
  header { flex: none; display: flex; align-items: center; gap: 4px; min-height: 60px; padding: 8px 18px 8px 6px; border-bottom: 1px solid var(--line); } header.manager { gap: 12px; padding-left: 18px; } header div { flex: 1; } .icon { width: 44px; height: 44px; color: var(--ink); }
  h1 { margin: 0; font-size: 17.5px; line-height: 1.25; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; } header p { margin: 0; font-size: 14px; color: var(--dim); }
  main { flex: 1; overflow-y: auto; padding: 18px 18px 26px; overflow-anchor: none; } .dim { color: var(--dim); } .btn { display: block; min-height: 44px; margin: 0 auto 18px; } .queued { width: fit-content; max-width: 88%; margin: 0 0 16px auto; padding: 10px 14px; border: 1px dashed var(--line); border-radius: 14px 14px 4px 14px; white-space: pre-wrap; overflow-wrap: anywhere; } .queued small { display: block; margin-top: 4px; font-size: 13.5px; color: var(--dim); }
  .live { margin: 0; color: var(--accent); font-weight: 600; }
  .down { position: fixed; right: 16px; bottom: calc(136px + env(safe-area-inset-bottom)); width: 46px; height: 46px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 50%; background: var(--panel); box-shadow: 0 3px 12px rgb(0 0 0 / .18); }
</style>
