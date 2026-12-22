<script lang="ts">
  import { lineCount } from '../pastes'
  import type { Turn } from '../types'
  let { turn }: { turn: Turn } = $props()
  /** Pasted images reach Claude as files. Show that there was an image, not where it was saved. */
  const images = /^.*[\\/]muntin-images[\\/][\w-]+\.\w+$/gm
</script>

{#each turn.images ?? [] as src}<img {src} alt="Attached" />{/each}
{#each turn.blocks as b}
  {#if b.t === 'p' && b.pasted}
    <details><summary><b>Pasted text</b><span>{lineCount(b.text)} {lineCount(b.text) === 1 ? 'line' : 'lines'}</span><i>{b.text.trim().split('\n')[0]}</i></summary><pre class="scroll">{b.text}</pre></details>
  {:else if b.t === 'p'}
    {const n = $derived(b.text.match(images)?.length ?? 0)}
    {const rest = $derived(b.text.replace(images, '').trim())}
    {#if rest}<p>{rest}</p>{/if}
    {#if n}<span>{n === 1 ? 'Image attached' : `${n} images attached`}</span>{/if}
  {/if}
{/each}

<style>
  p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; } p + p { margin-top: 8px; }
  details { margin: 8px 0; border: 1px solid color-mix(in srgb, var(--accent) 26%, transparent); border-radius: var(--r); font-size: 13.5px; font-weight: 420; }
  summary { display: flex; align-items: baseline; gap: 9px; padding: 6px 11px; cursor: pointer; list-style: none; } summary b { font-weight: 600; } summary b, summary span { flex: none; } summary i { flex: 1; min-width: 0; font: 12.5px/1.6 var(--mono); color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } [open] i { visibility: hidden; }
  pre { margin: 0; padding: 9px 11px; max-height: 320px; overflow: auto; border-top: 1px solid color-mix(in srgb, var(--accent) 20%, transparent); font: 12.5px/1.6 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
  img { max-height: 180px; max-width: 100%; border-radius: var(--r); display: block; margin: 6px 0; } span { font-size: 13.5px; font-weight: 400; color: var(--dim); }
</style>
