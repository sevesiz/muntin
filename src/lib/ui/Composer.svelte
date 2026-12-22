<script lang="ts">
  import { prefs, slashCommands, type SlashAction } from '../settings.svelte'
  import { pop } from '../motion'
  import { store } from '../store.svelte'
  let { session, autofocus = false }: { session: string; autofocus?: boolean } = $props()
  let images = $state<string[]>([])
  let pick = $state(0)
  let hidden = $state(false)
  const text = $derived(store.drafts[session] ?? '')
  const s = $derived(store.get(session))
  /** Typing into a waiting terminal could pick an answer, so sending stops until it is settled. */
  const held = $derived(s?.ask ? 'Answer the request above first' : s?.blocked ? 'Answer in the terminal first' : '')
  const ready = $derived(!held && (!!text.trim() || images.length > 0))
  type Command = { name: string; does: string; run: SlashAction }
  const commands = $derived<Command[]>([
    ...prefs.prompts.map((p) => ({ name: `/${p.name}`, does: p.text.split('\n')[0]!.slice(0, 80), run: { insert: p.text } })),
    ...(store.driver ? slashCommands.map((c) => ('settings' in c.run ? { ...c, run: { type: true } as const } : c)) : slashCommands),
  ])
  const hits = $derived(!hidden && /^\/\S*$/.test(text) ? commands.filter((c) => c.name.startsWith(text)) : [])

  const focus = (el: HTMLTextAreaElement) => { if (autofocus) el.focus({ preventScroll: true }) }
  function paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    images.push(...files.map((f) => URL.createObjectURL(f)))
  }
  function send(now = false) {
    if (!ready) { if (now) store.sendNow(session); return }
    store.send(session, text.trim(), $state.snapshot(images), now)
    store.drafts[session] = ''
    images = []
  }
  function run(c: Command) {
    if ('insert' in c.run) { store.drafts[session] = c.run.insert; hidden = true; return }
    if ('type' in c.run) { store.drafts[session] = c.name; hidden = true; return }
    store.drafts[session] = ''
    if ('settings' in c.run) store.settings = c.run.settings
    else if ('monitor' in c.run) store.openMonitor(c.run.monitor)
    else store.switcher = 'replace'
  }
  function key(e: KeyboardEvent) {
    if (e.isComposing) return // Enter must finish a Korean or Japanese character, not send.
    const hit = hits[pick]
    if (hit) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); run(hit); return }
      if (e.key === 'Escape') { e.stopPropagation(); hidden = true; return }
    }
    const box = e.currentTarget as HTMLTextAreaElement
    if (e.key === 'ArrowUp' && s?.waiting && !box.selectionStart && !box.selectionEnd && !e.shiftKey) { e.preventDefault(); store.takeBack(session); return }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.ctrlKey) }
  }
</script>

<div class="composer">
  {#if hits.length}
    <div class="slash scroll" transition:pop={{ y: 6, duration: 120 }} role="listbox" aria-label="Commands">
      {#each hits as c, i}<button role="option" aria-selected={i === pick} class={{ on: i === pick }} onpointermove={() => (pick = i)} onclick={() => run(c)}><b>{c.name}</b><span>{c.does}</span></button>{/each}
    </div>
  {/if}
  {#if images.length}
    <div class="imgs">{#each images as src, i}<button in:pop aria-label="Remove image {i + 1}" onclick={() => images.splice(i, 1)}><img {src} alt="Pasted {i + 1}" /></button>{/each}</div>
  {/if}
  <div class="row">
    <textarea id="in-{session}" rows="1" aria-label="Message" placeholder={held || (s?.status === 'running' ? 'Add a message while Claude works' : 'Message, or / for commands')} value={text}
      oninput={(e) => { store.drafts[session] = e.currentTarget.value; pick = 0; hidden = false }} onkeydown={key} onpaste={paste} {@attach focus}></textarea>
    {#if store.driver && s?.status === 'running' && !text}<button class="btn" onclick={() => store.driver?.stop(session)}>Stop</button>{:else}<button class="btn go" disabled={!ready} title={s?.status === 'running' ? 'Claude gets it after the current step. Ctrl+Enter doesn’t wait.' : undefined} onclick={() => send()}>Send</button>{/if}
  </div>
</div>

<style>
  .composer { position: relative; border: 1px solid var(--line); border-radius: calc(var(--r) + 4px); background: var(--panel); padding: 7px; font-size: 15px; transition: border-color .15s, box-shadow .15s; }
  .composer:focus-within { border-color: var(--dim); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
  .row { display: flex; align-items: flex-end; gap: 8px; }
  textarea { flex: 1; resize: none; border: 0; outline: 0; background: none; padding: 5px 8px; line-height: 1.5; field-sizing: content; max-height: 200px; }
  textarea::placeholder { color: var(--dim); opacity: 1; }
  .imgs { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 4px 8px; }
  img { display: block; height: 60px; max-width: 140px; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
  .slash { position: absolute; left: -1px; right: -1px; bottom: calc(100% + 6px); max-height: 232px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 10px 30px rgb(0 0 0 / .16); padding: 5px; z-index: 4; }
  .slash button { display: flex; gap: 14px; width: 100%; text-align: left; padding: 6px 10px; border-radius: 6px; font-size: 14px; }
  .slash .on { background: var(--soft); } .slash b { font: 600 13.5px/1.6 var(--mono); min-width: 118px; } .slash span { color: var(--dim); }
</style>
