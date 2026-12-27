<script lang="ts">
  import { keys } from '../system'
  import { buffer, call } from '../files.svelte'
  import { pop } from '../motion'
  import Icon from './Icon.svelte'
  import Markdown from './Markdown.svelte'
  import { isPicture, opener } from '../opener'
  import { store } from '../store.svelte'
  import type { FileCell } from '../types'
  let { cell }: { cell: FileCell } = $props()
  let q = $state(''), at = $state(0), files = $state<string[] | null>(null), failed = $state('')
  const picture = $derived(!cell.pick && isPicture(cell.path) && !/\.svg$/i.test(cell.path))
  const b = $derived(cell.path && !picture ? buffer(cell.folder, cell.path) : undefined)
  const choosing = $derived(cell.pick || !cell.path)
  /** Markdown can be shown as a page. */
  const paged = $derived(/\.(md|markdown)$/i.test(cell.path))
  const hits = $derived.by(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const name = (f: string) => f.slice(f.lastIndexOf('/') + 1).toLowerCase()
    const ok = (files ?? []).filter((f) => words.every((w) => f.toLowerCase().includes(w)))
    return words.length ? ok.sort((x, y) => Number(name(y).includes(words[0]!)) - Number(name(x).includes(words[0]!)) || x.length - y.length) : ok
  })
  $effect(() => { if (choosing) call('list_files', { folder: cell.folder }).then((f) => { files = f; failed = '' }, (e) => { failed = String(e) }) })
  $effect(() => { const now = b; if (!now) return; const t = setInterval(() => void now.check(), 1500); return () => clearInterval(t) })

  function pick(f: string) { store.setPath(cell, f); q = ''; at = 0 }
  function key(e: KeyboardEvent) {
    if (e.isComposing) return
    if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(at + 1, Math.min(hits.length, 200) - 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(at - 1, 0) }
    else if (e.key === 'Enter' && hits[at]) { e.preventDefault(); pick(hits[at]!) }
    else if (e.key === 'Escape' && cell.path) { e.stopPropagation(); store.pickFile(cell, false) }
  }
  const focus = (el: HTMLInputElement) => el.focus()
  const mount = (el: HTMLElement) => {
    const now = b!
    let off = () => {}, gone = false
    void import('../codemirror').then((m) => { if (!gone) off = m.edit(el, now, cell.at?.line) })
    return () => { gone = true; off() }
  }
</script>

<div class="top">
  {#if choosing}
    <input class="field" id="find-{cell.folder}" aria-label="Find a file" placeholder="Find a file in {cell.folder}" bind:value={q} oninput={() => (at = 0)} onkeydown={key} {@attach focus} />
    {#if cell.path}<button class="btn" onclick={() => store.pickFile(cell, false)}>Cancel</button>{/if}
  {:else}
    <button class="path" title="Open another file" onclick={() => store.pickFile(cell, true)}>{cell.path}</button>
    {#if paged}<button class="btn" onclick={() => store.setRead(cell, !cell.read)}>{cell.read ? 'Edit' : 'Read'}</button>{/if}
    {#if b?.dirty}<button class="btn go" onclick={() => b.save()}>Save <kbd>{keys('Ctrl S')}</kbd></button>{/if}
  {/if}
</div>
{#if choosing}
  <div class="scroll list">
    {#if failed}<p>{failed}</p>{:else if !files}<p>Listing files</p>{:else}
      {#each hits.slice(0, 200) as f, i (f)}<button class={{ on: i === at }} onclick={() => pick(f)}>{f}</button>{:else}<p>{q ? `No file matches “${q}”.` : 'This folder has no files.'}</p>{/each}
      {#if hits.length > 200}<p>{hits.length - 200} more. Type to narrow the list.</p>{/if}
    {/if}
  </div>
{:else if picture}
  <div class="scroll picture">{#await opener.picture({ folder: cell.folder, path: cell.path }, cell.path) then src}<img {src} alt={cell.path} />{:catch e}<p>{e}</p>{/await}</div>
{:else if b}
  {#if cell.at?.note}{#key cell.at?.n}<div class="told" in:pop={{ y: -6 }}><Icon name="note" /><span>{cell.at?.note}</span><button class="icon" aria-label="Hide note" onclick={() => store.hideNote(cell)}><Icon name="close" /></button></div>{/key}{/if}
  {#if b.conflict}<div class="warn"><span>This file changed on disk while you were editing.</span><button class="btn" onclick={() => b.load()}>Discard my edits</button><button class="btn" onclick={() => b.save(true)}>Keep mine</button></div>{/if}
  {#if b.eol === 'mixed'}<div class="warn"><span>This file mixes two kinds of line endings. Saving makes them all LF.</span></div>{/if}
  {#if b.error}<p class="err">{b.error}</p>
  {:else if b.loaded && paged && cell.read}{#key `${b.path}:${b.loaded}`}<article class="scroll"><Markdown text={b.state?.doc.toString() ?? b.text} folder={cell.folder} near={cell.path.slice(0, Math.max(cell.path.lastIndexOf('/'), 0))} /></article>{/key}
  {:else if b.loaded}{#key `${b.path}:${b.loaded}:${cell.at?.n}`}<div class="code" {@attach mount}></div>{/key}{/if}
{/if}

<style>
  .picture { flex: 1; padding: 14px; } .picture img { display: block; max-width: 100%; margin: auto; } .picture p { color: var(--dim); }
  .top { display: flex; align-items: center; gap: 8px; padding: 6px 10px 6px 14px; min-height: 44px; flex: none; } .top .field { flex: 1; }
  .path { flex: 1; text-align: left; font: 13px var(--mono); color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .path:hover { color: var(--ink); text-decoration: underline; }
  .list { flex: 1; min-height: 0; padding: 0 8px 8px; }
  .list button { display: block; width: 100%; text-align: left; padding: 5px 8px; border-radius: 6px; font: 13px/1.5 var(--mono); overflow-wrap: anywhere; } .list button:hover, .on { background: var(--soft); }
  p { margin: 4px 8px; font-size: 14px; color: var(--dim); } .err { margin: 12px 16px; }
  .code { flex: 1; min-height: 0; overflow: hidden; isolation: isolate; }
  .told { display: flex; align-items: flex-start; gap: 10px; padding: 8px 6px 8px 14px; background: color-mix(in srgb, var(--accent) 12%, var(--bg)); font-size: 14px; line-height: 1.5; flex: none; } .told span { flex: 1; padding-top: 3px; } .told > :global(svg) { margin-top: 7px; color: var(--accent); }
  .code:global(.found .cm-activeLine) { animation: found 1.6s ease-out; }
  @keyframes -global-found { from { background-color: color-mix(in srgb, var(--accent) 45%, transparent); } }
  article { flex: 1; min-height: 0; padding: 10px 26px 30px; } article > :global(*) { max-width: 780px; margin-inline: auto; }
  .warn { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 14px; font-size: 13.5px; background: var(--soft); flex: none; } .warn span { flex: 1 1 200px; }
</style>
