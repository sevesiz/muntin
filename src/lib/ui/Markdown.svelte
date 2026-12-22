<!-- Draws Markdown from tokens. HTML in a message is shown as text and never run. -->
<script lang="ts">
  import type { Token, Tokens } from 'marked'
  import { read } from '../markdown'
  import { copy } from '../copy'
  import { named, pieces } from '../paths'
  import { store } from '../store.svelte'
  import FileName from './FileName.svelte'
  /** `folder` is where the files are that the text names, and `seen` the ones its session worked on. */
  let { text, folder, seen, near }: { text: string; folder?: string; seen?: string[]; near?: string } = $props()
  const tokens = $derived(read(text))
  const plain = (s: string) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
  const local = (href: string) => { try { return folder ? named(decodeURI(href)) : undefined } catch { return } }
  const web = (href: string) => /^https?:\/\//i.test(href)
</script>

{#snippet inline(list: Token[], bare = !folder)}
  {#each list as k}{#if k.type === 'strong'}<strong>{@render inline(k.tokens ?? [], bare)}</strong>{:else if k.type === 'em'}<em>{@render inline(k.tokens ?? [], bare)}</em>{:else if k.type === 'del'}<del>{@render inline(k.tokens ?? [], bare)}</del>{:else if k.type === 'codespan'}{const n = $derived(bare ? undefined : named(plain(k.text)))}{#if n}<FileName {...n} text={plain(k.text)} folder={folder!} {seen} {near} code />{:else}<code>{plain(k.text)}</code>{/if}{:else if k.type === 'br'}<br />{:else if k.type === 'link' && web(k.href)}<a href={k.href} title={k.href} onclick={(e) => { e.preventDefault(); if (store.driver) store.driver.link(k.href); else open(k.href, '_blank', 'noopener') }}>{@render inline(k.tokens ?? [], true)}</a>{:else if k.type === 'link' && !bare && local(k.href)}<FileName {...local(k.href)!} text={plain(k.text)} folder={folder!} {seen} {near} />{:else if 'tokens' in k && k.tokens}{@render inline(k.tokens, bare)}{:else if bare}{plain('text' in k ? k.text : k.raw)}{:else}{#each pieces(plain('text' in k ? k.text : k.raw)) as p}{#if typeof p === 'string'}{p}{:else}<FileName {...p} folder={folder!} {seen} {near} />{/if}{/each}{/if}{/each}
{/snippet}

{#snippet block(list: Token[])}
  {#each list as k}
    {#if k.type === 'paragraph'}<p>{@render inline(k.tokens ?? [])}</p>
    {:else if k.type === 'text'}{@render inline(k.tokens ?? [k])}
    {:else if k.type === 'heading'}<svelte:element this={`h${Math.min(6, k.depth + 2)}`} class={{ big: k.depth <= 2 }}>{@render inline(k.tokens ?? [])}</svelte:element>
    {:else if k.type === 'code'}
      <figure><figcaption><span>{k.lang || 'text'}</span><button onclick={() => copy(k.text)}>Copy</button></figcaption><pre class="scroll">{k.text}</pre></figure>
    {:else if k.type === 'list'}
      {const l = $derived(k as Tokens.List)}
      <svelte:element this={l.ordered ? 'ol' : 'ul'} start={l.ordered && l.start !== 1 ? Number(l.start) : undefined}>{#each l.items as i}<li>{#if i.task}<input type="checkbox" checked={i.checked} disabled aria-label={i.checked ? 'Done' : 'Not done'} /> {/if}{@render block(i.tokens.filter((x) => x.type !== 'checkbox'))}</li>{/each}</svelte:element>
    {:else if k.type === 'table'}
      {const b = $derived(k as Tokens.Table)}
      <div class="scroll"><table><thead><tr>{#each b.header as c}<th>{@render inline(c.tokens)}</th>{/each}</tr></thead><tbody>{#each b.rows as r}<tr>{#each r as c}<td>{@render inline(c.tokens)}</td>{/each}</tr>{/each}</tbody></table></div>
    {:else if k.type === 'blockquote'}<blockquote>{@render block(k.tokens ?? [])}</blockquote>
    {:else if k.type === 'hr'}<hr />
    {:else if k.type !== 'space' && k.type !== 'def'}<p>{k.raw}</p>{/if}
  {/each}
{/snippet}

{@render block(tokens)}

<style>
  p, ul, ol, figure, blockquote, .scroll { margin: 0 0 14px; }
  p, li { overflow-wrap: anywhere; text-wrap: pretty; }
  ul, ol { padding-left: 24px; } li + li { margin-top: 4px; } li > :global(ul), li > :global(ol) { margin: 4px 0 0; } li > :global(p:last-child) { margin-bottom: 0; }
  h3, h4, h5, h6 { margin: 22px 0 8px; font-size: 1.04em; line-height: 1.35; font-weight: 680; } .big { font-size: 1.16em; }
  :is(h3, h4, h5, h6):first-child { margin-top: 0; }
  code { font: .88em var(--mono); background: var(--soft); padding: .12em .35em; border-radius: 4px; overflow-wrap: anywhere; }
  strong { font-weight: 700; }
  a { color: var(--accent); text-underline-offset: 3px; }
  blockquote { padding-left: 14px; border-left: 2px solid var(--line); color: var(--dim); } blockquote > :global(:last-child) { margin-bottom: 0; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 20px 0; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { text-align: left; padding: 7px 16px 7px 0; border-bottom: 1px solid var(--line); vertical-align: top; } th { color: var(--dim); font-weight: 550; }
  figure { border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; background: var(--code); color: var(--code-ink); }
  figcaption { display: flex; justify-content: space-between; padding: 7px 12px; border-bottom: 1px solid var(--line); font-size: 13px; color: var(--dim); } figcaption button:hover { color: var(--ink); }
  pre.scroll { margin: 0; padding: 11px 12px; font: 13px/1.65 var(--mono); tab-size: 2; }
</style>
