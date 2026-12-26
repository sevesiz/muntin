<!-- The name of a file in a conversation. If the file exists, a click opens it beside the session. -->
<script lang="ts">
  import { from } from '../paths'
  import { links, type Found } from '../links.svelte'
  import { store } from '../store.svelte'
  import { mac } from '../system'
  let { name, line, text, folder, near = '', seen = [], code = false }: { name: string; line?: number; text: string; folder: string; near?: string; seen?: string[]; code?: boolean } = $props()
  /** In a page, a name is first looked up from the folder the page is in. */
  const beside = $derived(near ? from(near, name) : name)
  const found = $derived(links.get(folder, beside).length ? links.get(folder, beside) : links.get(folder, name))
  $effect(() => { links.want(folder, beside, seen); links.want(folder, name, seen) })
  let list = $state<HTMLElement>()
  const own = (path: string) => (mac ? path : path.replaceAll('/', '\\'))
  const full = (f: Found) => (!f.path ? own(f.folder) : f.folder === folder ? f.path : own(`${f.folder}/${f.path}`))
  function open(e: MouseEvent | KeyboardEvent) {
    if (found.length === 1) return store.openFound(found[0]!, line)
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    list!.style.left = `${Math.min(r.left, innerWidth - 380)}px`
    list!.style.top = `${Math.min(r.bottom + 5, innerHeight - 44 * found.length - 50)}px`
    list!.showPopover()
  }
</script>

{#if found.length}<!-- Not a button element, because that can't wrap like the text around it. --><span class={['file', { code }]} role="button" tabindex="0" title={found.length === 1 ? `${found[0]!.path ? 'Open' : 'Show the files in'} ${full(found[0]!)}` : `${found.length} files have this name`} onclick={open} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e) } }}>{text}</span>{#if found.length > 1}<span class="list" popover="auto" bind:this={list} role="group" aria-label="Files with this name"><small>Which one?</small>{#each found as f (full(f))}<button onclick={() => { list!.hidePopover(); store.openFound(f, line) }}>{full(f)}</button>{/each}</span>{/if}{:else if code}<code>{text}</code>{:else}{text}{/if}

<style>
  .file { cursor: pointer; color: var(--accent); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--accent) 45%, transparent); text-underline-offset: 3px; overflow-wrap: anywhere; user-select: text; } .file:hover { text-decoration-color: currentColor; }
  code, .code { font: .88em var(--mono); background: var(--soft); padding: .12em .35em; border-radius: 4px; overflow-wrap: anywhere; } .code:hover { background: color-mix(in srgb, var(--accent) 14%, var(--soft)); }
  .list { margin: 0; inset: auto; width: max-content; max-width: 370px; padding: 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); color: var(--ink); box-shadow: 0 14px 36px rgb(0 0 0 / .25); } .list:popover-open { display: grid; }
  small { padding: 3px 9px 5px; font-size: 13px; color: var(--dim); } .list button { padding: 6px 9px; border-radius: 6px; text-align: left; font: 13px/1.45 var(--mono); overflow-wrap: anywhere; } .list button:hover, .list button:focus-visible { background: var(--soft); }
</style>
