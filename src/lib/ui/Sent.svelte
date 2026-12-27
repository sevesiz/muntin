<!-- Files that an agent sent to the user. Pictures are shown, and the rest are names to open. -->
<script lang="ts">
  import { links } from '../links.svelte'
  import { isPicture, opener } from '../opener'
  import { base } from '../types'
  let { files, text = '', failed, folder, seen = [] }: { files: string[]; text?: string; failed?: string; folder?: string; seen?: string[] } = $props()
  $effect(() => { if (folder) for (const f of files) links.want(folder, f, seen) })
  const found = $derived(files.map((f) => (folder ? links.get(folder, f)[0] : undefined)))
</script>

<div class="sent">
  {#each files as f, i (f)}
    {const at = $derived(found[i])}
    {#if at && isPicture(f) && !failed}
      <button class="pic" title="Open {base(f)}" onclick={() => opener.open(at, f)}>{#await opener.picture(at, f)}<span>{base(f)}</span>{:then src}<img {src} alt={base(f)} />{:catch}<span>{base(f)}</span>{/await}</button>
    {:else if at}<button class="name" onclick={() => opener.open(at, f)}>{base(f)}</button>
    {:else}<span class="name gone">{base(f)}</span>{/if}
  {/each}
  {#if text}<p>{text}</p>{/if}
  {#if failed}<p>This didn’t arrive: {failed}</p>{/if}
</div>

<style>
  .sent { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; } p { flex-basis: 100%; margin: 0; font-size: .93em; color: var(--dim); overflow-wrap: anywhere; }
  .pic { max-width: min(100%, 460px); border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; background: var(--soft); } .pic:hover, .name:not(.gone):hover { border-color: var(--dim); }
  img { display: block; max-width: 100%; max-height: 340px; } .pic span { display: block; padding: 9px 12px; }
  .name { padding: 9px 12px; border: 1px solid var(--line); border-radius: var(--r); font: 13px/1.5 var(--mono); overflow-wrap: anywhere; text-align: left; } .gone { color: var(--dim); }
</style>
