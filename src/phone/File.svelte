<!-- A file that a conversation names. -->
<script lang="ts">
  import { tick } from 'svelte'
  import { isPicture } from '../lib/opener'
  import { base } from '../lib/types'
  import Icon from '../lib/ui/Icon.svelte'
  import Markdown from '../lib/ui/Markdown.svelte'
  import { copy } from '../lib/copy'
  import { fileUrl, link } from './link.svelte'
  let { session, name, pick, line }: { at: 'file'; session: string; name: string; pick: number; line?: number } = $props()
  const url = $derived(fileUrl(session, name, pick)), page = $derived(/\.(md|markdown)$/i.test(name) && !line)
  let raw = $state(false), full = $state(false), wrap = $state(true), failed = $state(false), mark = $state<HTMLElement>()
  const why: Record<number, string> = { 404: 'This file isn’t on the computer any more, or the conversation doesn’t name it.', 401: 'This phone was removed.', 504: 'The computer doesn’t answer.' }
  async function load(): Promise<{ kind: string; text: string }> {
    const r = await fetch(url)
    if (!r.ok) throw r.status === 422 ? await r.text() : (why[r.status] ?? 'The file couldn’t be opened.')
    const kind = r.headers.get('x-kind') ?? 'other'
    if (kind !== 'text') { void r.body?.cancel(); return { kind, text: '' } }
    const text = (await r.text()).replaceAll('\r\n', '\n')
    void tick().then(() => mark?.scrollIntoView({ block: 'center' }))
    return { kind, text }
  }
  const cut = (text: string, n: number) => { const l = text.split('\n'), i = Math.min(l.length, n) - 1; return [l.slice(0, i).map((x) => x + '\n').join(''), l[i] ?? '', l.slice(i + 1).map((x) => '\n' + x).join('')] }
</script>

<header><button class="icon" aria-label="Back" onclick={() => link.back()}><Icon name="left" /></button><div><h1>{base(name)}</h1>{#if name !== base(name)}<p>{name}</p>{/if}</div><a class="btn" href={fileUrl(session, name, pick, true)} download={base(name)}>Save</a></header>
{#if isPicture(name)}
  <main class="picture">{#if failed}<p>This picture couldn’t be shown. It may not be on the computer any more.</p>{:else}<button class={{ full }} aria-label={full ? 'Fit to the screen' : 'Show in full size'} onclick={() => (full = !full)}><img src={url} alt={base(name)} onerror={() => (failed = true)} /></button>{/if}</main>
{:else}
  <main>
    {#await load()}<p>Opening</p>
    {:then f}
      {#if f.kind === 'text'}
        <div class="acts">{#if page}<button class="btn" onclick={() => (raw = !raw)}>{raw ? 'Read' : 'Show as text'}</button>{/if}{#if !page || raw}<button class="btn" onclick={() => (wrap = !wrap)}>{wrap ? 'Long lines' : 'Wrap lines'}</button>{/if}<button class="btn" onclick={() => copy(f.text)}>Copy</button></div>
        {#if page && !raw}<Markdown text={f.text} />
        {:else if line}{const [a, b, c] = $derived(cut(f.text, line))}<pre class={['scroll', { wrap }]}>{a}<mark bind:this={mark}>{b || ' '}</mark>{c}</pre>
        {:else}<pre class={['scroll', { wrap }]}>{f.text}</pre>{/if}
      {:else}<p>{f.kind === 'pdf' ? 'A PDF opens in a page of its own.' : 'This kind of file can’t be shown here. Save it to open it with another app.'}</p>{#if f.kind === 'pdf'}<a class="btn go" href={url} target="_blank" rel="noopener">Open the PDF</a>{/if}{/if}
    {:catch e}<p>{e}</p>{/await}
  </main>
{/if}

<style>
  header { flex: none; display: flex; align-items: center; gap: 4px; min-height: 60px; padding: 8px 14px 8px 6px; border-bottom: 1px solid var(--line); } header div { flex: 1; } .icon { width: 44px; height: 44px; color: var(--ink); } h1 { margin: 0; font-size: 17px; line-height: 1.25; overflow-wrap: anywhere; } header p { margin: 0; font: 12.5px/1.35 var(--mono); color: var(--dim); overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  main { flex: 1; overflow: auto; padding: 14px 18px 40px; } main > p { color: var(--dim); } .btn { display: inline-flex; align-items: center; min-height: 44px; text-decoration: none; } .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  pre { margin: 0; font: 13px/1.6 var(--mono); tab-size: 2; } .wrap { white-space: pre-wrap; overflow-wrap: anywhere; } mark { background: color-mix(in srgb, var(--accent) 22%, transparent); color: inherit; }
  .picture { padding: 0; display: grid; } .picture button { min-height: 100%; display: grid; place-items: center; } .picture p { padding: 18px; } img { display: block; max-width: 100%; max-height: calc(100dvh - 80px); } .full { place-items: start; } .full img { max-width: none; max-height: none; }
</style>
