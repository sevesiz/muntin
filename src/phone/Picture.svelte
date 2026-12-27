<!-- A picture from a conversation. It is large, so it only comes when it is wanted. -->
<script lang="ts">
  import { link } from './link.svelte'
  let { session, turn, ref }: { session: string; turn: string; ref: string } = $props()
  const seen = (el: HTMLElement) => { const o = new IntersectionObserver((x) => { if (x.some((e) => e.isIntersecting)) { o.disconnect(); near = true } }); o.observe(el); return () => o.disconnect() }
  let near = $state(false), big = $state(false)
  const got = $derived(near ? link.ask<{ src: string }>('picture', { session, turn, ref }) : null)
</script>

<div {@attach seen}>{#if got}{#await got}<span>Loading the picture</span>{:then { src }}{#if /^data:image\//.test(src)}<button class={{ big }} aria-label={big ? 'Make it smaller' : 'Make it larger'} onclick={() => (big = !big)}><img {src} alt="From the conversation" /></button>{:else}<span>This picture is no longer kept.</span>{/if}{:catch}<span>The picture couldn’t be loaded.</span>{/await}{/if}</div>

<style>
  div { min-height: 40px; margin: 6px 0; } span { font-size: 14px; color: var(--dim); } img { display: block; max-width: 100%; max-height: 260px; border-radius: 8px; border: 1px solid var(--line); }
  .big { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: rgb(0 0 0 / .85); overflow: auto; } .big img { max-height: 100dvh; border: 0; }
</style>
