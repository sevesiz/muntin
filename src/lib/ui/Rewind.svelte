<!-- Claude Code's rewind menu: go back to the point before a message. The choices and their effects come from Claude Code. -->
<script lang="ts">
  import { backdrop } from '../backdrop'
  import { untrack } from 'svelte'
  import { asked, changed, clock, exchanges, parts } from '../exchange'
  import type { Screen } from '../menus'
  import { fade, pop } from '../motion'
  import { store } from '../store.svelte'
  const { id, turn: start } = untrack(() => store.menu!), menus = store.menus
  const s = $derived(store.get(id))
  const list = $derived(exchanges(s?.turns ?? []).filter((e) => e.ask).reverse())
  let turn = $state(start ?? ''), menu = $state.raw<(Screen & { kind: 'options' }) | null>(null), busy = $state(''), error = $state(''), q = $state('')
  const hits = $derived(list.filter((e) => asked(e).toLowerCase().includes(q.trim().toLowerCase())))
  const chosen = $derived(list.find((e) => e.id === turn))
  const does: Record<string, string> = { 'Restore code and conversation': 'Undo Claude’s edits since then, and forget what was said.', 'Restore conversation': 'Forget what was said since then. Files stay as they are.', 'Restore code': 'Undo Claude’s edits since then. The conversation stays.', 'Summarize from here': 'Shorten this message and everything after it, to free up context.', 'Summarize up to here': 'Shorten everything before this message, to free up context.' }
  let open = false, gone = false
  async function pick(t: string) {
    turn = t; error = ''; busy = 'Looking at what can be restored'
    try { menu = await menus.rewindTo(id, t); open = true; if (gone) await menus.closeMenu(id) } catch (e) { error = String(e); turn = '' }
    busy = ''
  }
  async function back() { menu = null; turn = ''; open = false; busy = 'Going back'; await menus.closeMenu(id); busy = '' }
  async function run(option: string) {
    busy = option.startsWith('Summarize') ? 'Summarizing' : 'Restoring'; open = false
    try { await menus.rewind(id, turn, option); if (!gone) store.menu = null; document.getElementById(`in-${id}`)?.focus() } catch (e) { error = String(e); menu = null; turn = '' }
    busy = ''
  }
  $effect(() => { untrack(() => { if (turn) void pick(turn) }); return () => { gone = true; if (open) void menus.closeMenu(id) } })
  const focus = (el: HTMLElement) => el.focus()
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" transition:fade|global {@attach backdrop(() => (store.menu = null))}>
  <div class="box" transition:pop|global role="dialog" aria-modal="true" aria-label="Rewind">
    <h2>Rewind</h2>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if turn && chosen}
      <p>To the point before you sent this:</p>
      <blockquote>{asked(chosen)}<small>{clock(chosen.ask?.at)}</small></blockquote>
      {#if menu && !busy}
        {#each menu.notes.filter((n) => /restored|unchanged|⚠/i.test(n)) as n}<p class={{ warn: n.startsWith('⚠') }}>{n.replace(/^⚠\s*/, '')}</p>{/each}
        <div class="list">{#each menu.options.filter((o) => o !== 'Never mind') as o, i (o)}<button class="pick" {@attach (el) => { if (!i) focus(el) }} onclick={() => run(o)}><b>{o}</b>{#if does[o]}<small>{does[o]}</small>{/if}</button>{/each}</div>
        <div class="acts"><button class="btn" onclick={back}>Another message</button><button class="btn" onclick={() => (store.menu = null)}>Cancel</button></div>
      {:else}<p role="status">{busy}…</p>{/if}
    {:else if busy}<p role="status">{busy}…</p>
    {:else}
      <p>Go back to the point before a message. You choose next what to restore.</p>
      {#if list.length > 6}<input class="field" id="rewind-q" aria-label="Search your messages" placeholder="Search your messages" bind:value={q} {@attach focus} />{/if}
      <div class="list scroll">
        {#each hits as e, i (e.id)}
          {const files = $derived(changed(parts(e.rest).steps))}
          <button class="pick" {@attach (el) => { if (!i && list.length <= 6) focus(el) }} onclick={() => pick(e.id)}><b>{asked(e)}</b><small>{clock(e.ask?.at)}{files.length ? `, ${files.length === 1 ? files[0]!.file : `${files.length} files`} changed after it` : ''}</small></button>
        {:else}<p>{q ? 'No message matches.' : 'There are no messages to go back to.'}</p>{/each}
      </div>
      <div class="acts"><button class="btn" onclick={() => (store.menu = null)}>Cancel</button></div>
    {/if}
  </div>
</div>

<style>
  .back { position: absolute; inset: 0; z-index: 20; background: rgb(0 0 0 / .32); display: grid; place-items: start center; padding: 72px 16px 16px; }
  .box { width: min(560px, 100%); max-height: calc(100vh - 150px); display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; background: var(--panel); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(0 0 0 / .3); }
  h2 { margin: 0; font-size: 18px; } p { margin: 0; color: var(--dim); font-size: 14.5px; } .warn { color: var(--wait); } .error { color: var(--del); }
  blockquote { margin: 0; padding: 10px 14px; border-radius: var(--r); background: color-mix(in srgb, var(--accent) 11%, var(--bg)); overflow-wrap: anywhere; max-height: 130px; overflow-y: auto; } small { display: block; font-size: 13.5px; color: var(--dim); }
  .list { display: grid; gap: 2px; margin: 0 -10px; min-height: 0; } .pick { display: block; width: 100%; padding: 8px 10px; border-radius: 8px; text-align: left; } .pick:hover, .pick:focus-visible { background: var(--soft); } b { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .acts { display: flex; gap: 8px; }
</style>
