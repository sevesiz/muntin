<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte'
  import { link, newKey } from './link.svelte'
  import { shrink } from './shrink'
  let { id, codex, busy, stops, onsent }: { id: string; codex: boolean; busy: boolean; stops: boolean; onsent: () => void } = $props()
  const MOST = 10
  let sending = $state(false), stopping = $state(false), adding = $state(false), problem = $state('')
  /** The same for a second try, so that a message whose answer got lost isn't sent twice. */
  let key = '', last = ''
  const text = $derived(link.drafts[id] ?? ''), pics = $derived(link.pics[id] ?? [])
  const why = (x: unknown, more = '') => (x instanceof Error ? `The computer doesn’t answer.${more}` : String(x))
  async function send(e: SubmitEvent) {
    e.preventDefault()
    const now = text.trim(), list = pics
    if (!(now || list.length) || sending || adding) return
    sending = true; problem = ''
    try {
      const pictures = await link.upload(list), what = JSON.stringify([now, pictures])
      if (what !== last) { last = what; key = newKey() }
      await link.ask('send', { session: id, text: now, pictures, key })
      last = ''
      // What was added meanwhile stays.
      if (text.trim() === now) link.draft(id, '')
      link.picture(id, pics.filter((p) => !list.includes(p)))
      onsent()
    } catch (x) { problem = why(x, ' Your message is still here.') }
    sending = false
  }
  async function add(e: Event & { currentTarget: HTMLInputElement }) {
    const box = e.currentTarget, files = [...(box.files ?? [])], room = MOST - pics.length
    // So that the same one can be chosen again.
    box.value = ''
    problem = files.length > room ? `A message takes ${MOST} pictures.` : ''
    adding = true
    for (const f of files.slice(0, room)) {
      try { const blob = await shrink(f); link.picture(id, [...pics, { blob, src: URL.createObjectURL(blob) }]) } catch (x) { problem = String(x) }
    }
    adding = false
  }
  async function stop() {
    stopping = true; problem = ''
    try { await link.ask('stop', { session: id }); onsent() } catch (x) { problem = why(x) }
    // If it still works then, it can be tried again.
    setTimeout(() => (stopping = false), 4000)
  }
  $effect(() => { if (!stops) stopping = false })
</script>

<form onsubmit={send}>
  {#if problem}<p role="alert">{problem}</p>{/if}
  {#if pics.length}<div class="pics">{#each pics as p, i (p)}<button type="button" aria-label="Remove picture {i + 1}" disabled={sending} onclick={() => link.picture(id, pics.filter((x) => x !== p))}>{#if p.src}<img src={p.src} alt="" />{:else}<Icon name="picture" />{/if}<i><Icon name="close" /></i></button>{/each}</div>{/if}
  <label class="add"><input type="file" accept="image/*" multiple aria-label="Add pictures" disabled={sending || adding || pics.length >= MOST} onchange={add} /><Icon name="picture" /></label>
  <textarea class="field" rows="1" aria-label="Message to {codex ? 'Codex' : 'Claude'}" placeholder={busy ? 'It gets this when it can' : `Reply to ${codex ? 'Codex' : 'Claude'}`} value={text} oninput={(e) => link.draft(id, e.currentTarget.value)}></textarea>
  {#if stops && !text.trim() && !pics.length && !sending}<button type="button" class="btn" disabled={stopping} onclick={stop}>{stopping ? 'Stopping' : 'Stop'}</button>
  {:else}<button class="btn go" disabled={!(text.trim() || pics.length) || sending || adding}>{sending && pics.length ? 'Sending' : 'Send'}</button>{/if}
</form>

<style>
  form { flex: none; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; padding: 10px 14px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--bg); } p { flex: 1 0 100%; margin: 0; color: var(--del); font-size: 14.5px; }
  /* Below 16 px, iPhones zoom in on a field. */
  .field { flex: 1; min-width: 0; min-height: 46px; max-height: 32dvh; padding: 10px 13px; font: inherit; font-size: 16px; line-height: 1.45; border-radius: 12px; resize: none; field-sizing: content; } .btn { min-height: 46px; padding: 0 18px; border-radius: 12px; font-size: 16px; }
  .add { position: relative; width: 44px; height: 46px; margin: 0 -6px 0 -8px; display: grid; place-items: center; color: var(--dim); } .add input { position: absolute; inset: 0; width: 100%; opacity: 0; } .add:has(:focus-visible) { outline: 2px solid var(--accent); border-radius: 10px; } .add:has(:disabled) { opacity: .45; }
  .pics { flex: 1 0 100%; display: flex; gap: 10px; overflow-x: auto; padding: 4px 0; } .pics button { flex: none; position: relative; width: 68px; height: 68px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 10px; background: var(--soft); color: var(--dim); overflow: hidden; } .pics img { width: 100%; height: 100%; object-fit: cover; } .pics i { position: absolute; top: 3px; right: 3px; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; background: var(--ink); color: var(--bg); }
</style>
