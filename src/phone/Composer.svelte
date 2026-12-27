<script lang="ts">
  import { link } from './link.svelte'
  let { id, codex, busy, onsent }: { id: string; codex: boolean; busy: boolean; onsent: () => void } = $props()
  let sending = $state(false), problem = $state('')
  /** The same for a second try, so that a message whose answer got lost isn't sent twice. */
  let key = '', last = ''
  const text = $derived(link.drafts[id] ?? '')
  async function send(e: SubmitEvent) {
    e.preventDefault()
    const now = text.trim()
    if (!now || sending) return
    if (now !== last) { last = now; key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('') }
    sending = true; problem = ''
    try {
      await link.ask('send', { session: id, text: now, key })
      last = ''
      // What was typed meanwhile stays.
      if (text.trim() === now) link.draft(id, '')
      onsent()
    } catch (x) { problem = x instanceof Error ? 'The computer doesn’t answer. Your message is still here.' : String(x) }
    sending = false
  }
</script>

<form onsubmit={send}>
  {#if problem}<p role="alert">{problem}</p>{/if}
  <textarea class="field" rows="1" aria-label="Message to {codex ? 'Codex' : 'Claude'}" placeholder={busy ? 'It gets this when it can' : `Reply to ${codex ? 'Codex' : 'Claude'}`} value={text} oninput={(e) => link.draft(id, e.currentTarget.value)}></textarea>
  <button class="btn go" disabled={!text.trim() || sending}>Send</button>
</form>

<style>
  form { flex: none; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; padding: 10px 14px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--bg); } p { flex: 1 0 100%; margin: 0; color: var(--del); font-size: 14.5px; }
  /* Below 16 px, iPhones zoom in on a field. */
  .field { flex: 1; min-width: 0; min-height: 46px; max-height: 32dvh; padding: 10px 13px; font: inherit; font-size: 16px; line-height: 1.45; border-radius: 12px; resize: none; field-sizing: content; } .btn { min-height: 46px; padding: 0 18px; border-radius: 12px; font-size: 16px; }
</style>
