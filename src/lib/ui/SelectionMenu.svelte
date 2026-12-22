<script lang="ts">
  import { copy } from '../copy'
  import { pop } from '../motion'
  import { store } from '../store.svelte'
  let menu = $state<null | { x: number; y: number; text: string; session: string }>(null)

  function check() {
    const sel = getSelection()
    const text = sel?.toString().trim() ?? ''
    const node = sel?.anchorNode
    const host = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-session]')
    if (!text || !host || !sel?.rangeCount) { menu = null; return }
    const r = sel.getRangeAt(0).getBoundingClientRect()
    menu = { x: Math.min(Math.max(r.left + r.width / 2, 130), innerWidth - 130), y: Math.max(r.top - 44, 4), text, session: host.dataset.session! }
  }
  function done() { getSelection()?.removeAllRanges(); menu = null }
</script>

<svelte:document onpointerup={() => setTimeout(check)} onkeyup={(e) => e.shiftKey && check()} onscrollcapture={() => (menu = null)} />

{#if menu}
  {const m = $derived(menu)}
  <div style:left="{m.x}px" style:top="{m.y}px" role="toolbar" in:pop={{ duration: 120 }} aria-label="Selection">
    <button onpointerup={(e) => e.stopPropagation()} onclick={() => { copy(m.text); done() }}>Copy</button>
    <button onpointerup={(e) => e.stopPropagation()} onclick={() => { store.draftVerify(m.session, m.text); done() }}>Verify in new session</button>
  </div>
{/if}

<style>
  div { position: fixed; z-index: 30; translate: -50% 0; display: flex; background: var(--ink); color: var(--panel); border-radius: var(--r); box-shadow: 0 6px 20px rgb(0 0 0 / .25); overflow: hidden; }
  button { padding: 0 13px; min-height: 36px; font-size: 14px; font-weight: 600; white-space: nowrap; }
  button:hover { background: color-mix(in srgb, var(--panel) 18%, transparent); }
</style>
