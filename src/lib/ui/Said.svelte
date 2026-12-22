<script lang="ts">
  import type { Turn } from '../types'
  let { turn }: { turn: Turn } = $props()
  /** Pasted images reach Claude as files. Show that there was an image, not where it was saved. */
  const images = /^.*[\\/]muntin-images[\\/][\w-]+\.\w+$/gm
</script>

{#each turn.images ?? [] as src}<img {src} alt="Attached" />{/each}
{#each turn.blocks as b}
  {#if b.t === 'p'}
    {const n = $derived(b.text.match(images)?.length ?? 0)}
    {const rest = $derived(b.text.replace(images, '').trim())}
    {#if rest}<p>{rest}</p>{/if}
    {#if n}<span>{n === 1 ? 'Image attached' : `${n} images attached`}</span>{/if}
  {/if}
{/each}

<style>
  p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; } p + p { margin-top: 8px; }
  img { max-height: 180px; max-width: 100%; border-radius: var(--r); display: block; margin: 6px 0; } span { font-size: 13.5px; font-weight: 400; color: var(--dim); }
</style>
