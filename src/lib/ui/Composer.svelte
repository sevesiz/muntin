<script lang="ts">
  import { keys, mod } from '../system'
  import type { Attachment } from 'svelte/attachments'
  import { codexChoices, codexCommands, prefs, sessionChoices, slashCommands, type SlashAction } from '../settings.svelte'
  import { pop } from '../motion'
  import { fill, fold, folds, hold, marked, saidIn, tokens } from '../pastes'
  import { store } from '../store.svelte'
  import { goesUp, own } from '../cloud.svelte'
  import { nameOf } from '../types'
  import { tick, untrack } from 'svelte'
  let { session, autofocus = false }: { session: string; autofocus?: boolean } = $props()
  const images = $derived(store.pictures[session] ?? [])
  let pick = $state(0)
  let hidden = $state(false)
  const text = $derived(store.drafts[session] ?? '')
  const pastes = $derived(tokens(text, store.pasted[session]))
  const s = $derived(store.get(session))
  /** Typing into a waiting terminal could pick an answer, so sending stops until it is settled. */
  const held = $derived(s?.ask ? 'Answer the request above first' : s?.blocked ? 'Answer above first' : '')
  const ready = $derived(!held && (!!text.trim() || images.length > 0))
  /** Its messages go to Anthropic's cloud, where the commands and modes of this computer mean nothing. */
  const up = $derived(!!s && (own(s) || goesUp(s)))
  type Command = { name: string; does: string; run: SlashAction | { file: string } }
  let added = $state.raw<{ name: string; does: string }[]>([]), files = $state.raw<string[]>([])
  let caret = $state(0), dropping = $state(false)
  const commands = $derived<Command[]>([
    ...prefs.prompts.map((p) => ({ name: `/${p.name}`, does: p.text.split('\n')[0]!.slice(0, 80), run: { insert: p.text } })),
    ...(s?.agent ? codexCommands : store.driver ? slashCommands.map((c) => ('settings' in c.run ? { ...c, run: { type: true } as const } : c)) : slashCommands),
    ...added.filter((a) => !slashCommands.some((c) => c.name === a.name)).map((a) => ({ ...a, run: { type: true } as const })),
  ])
  /** The file name being typed after an @, up to the cursor. */
  const at = $derived(/(?:^|\s)@([^\s"@]*)$/.exec(text.slice(0, caret))?.[1])
  const hits = $derived.by((): Command[] => {
    if (hidden || up) return []
    if (/^\/\S*$/.test(text) || (s?.agent && /^\$\S*$/.test(text))) { const q = text.toLowerCase(), all = commands.filter((c) => c.name.toLowerCase().includes(q.slice(1)) && (q[0] === '/' || c.name[0] === '$')); return [...all.filter((c) => c.name.toLowerCase().startsWith(q)), ...all.filter((c) => !c.name.toLowerCase().startsWith(q))] }
    if (at === undefined) return []
    const q = at.toLowerCase(), name = (f: string) => f.slice(f.lastIndexOf('/') + 1).toLowerCase(), all = files.filter((f) => f.toLowerCase().includes(q))
    return [...all.filter((f) => name(f).startsWith(q)), ...all.filter((f) => !name(f).startsWith(q))].slice(0, 40).map((f) => ({ name: f.slice(f.lastIndexOf('/') + 1), does: f, run: { file: f } }))
  })
  const folder = $derived(s?.folder)
  const agent = $derived(s?.agent)
  $effect(() => { if (folder && /^[/$]/.test(text)) void store.addedIn(folder, agent).then((l) => (added = l), () => {}) })
  $effect(() => { if (folder && at !== undefined) void store.filesIn(folder).then((l) => (files = l)) })
  const mode = $derived(s?.mode ?? prefs.options[session]?.mode ?? '')
  const modeName = $derived((s?.agent ? codexChoices : sessionChoices).mode.find(([v]) => v && v === mode)?.[1] ?? (mode ? mode[0]!.toUpperCase() + mode.slice(1) : 'Default'))

  const focus = (el: HTMLTextAreaElement) => { if (autofocus) el.focus({ preventScroll: true }) }
  /** The box is as tall as its text. Safari before 26.2 can't do that by itself. */
  const grow = CSS.supports('field-sizing', 'content') ? undefined : (el: HTMLTextAreaElement) => {
    $effect(() => { void text; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` })
  }
  const picture = (f: File) => /^image\/(png|jpeg|gif|webp)$/.test(f.type)
  /** Pictures show above the message. Of other files a copy is kept, and its path goes in the text. */
  async function take(list: File[]) {
    const added = list.filter(picture).map((f) => URL.createObjectURL(f))
    if (added.length) store.pictures[session] = [...images, ...added]
    for (const f of list.filter((f) => !picture(f))) {
      if (f.size > 30e6) { store.notify('note', `${f.name} is larger than 30 MB. Write its path in the message instead.`, session); continue }
      try { const path = (await store.driver?.keep(f)) ?? f.name; store.drafts[session] = `${(store.drafts[session] ?? '').trimEnd()} @"${path}" `.trimStart() }
      catch (e) { store.notify('failed', `${f.name} couldn’t be added. ${e}`, session) }
    }
  }
  const kept = () => (store.pasted[session] ??= [])
  // A message that comes back to the box brings its pasted texts along.
  $effect.pre(() => { if (marked(text)) untrack(() => { const t = fold(text, kept()); store.drafts[session] = t; caret = t.length }) })
  /** Changes the box as if by typing, so Ctrl+Z works. */
  function replace(from: number, to: number, by: string) {
    const box = document.getElementById(`in-${session}`) as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(from, to)
    document.execCommand(by ? 'insertText' : 'delete', false, by)
  }
  const unfold = (p: { token: string; text: string; from: number }) => replace(p.from, p.from + p.token.length, p.text)
  function paste(e: ClipboardEvent) {
    const long = e.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? ''
    if (folds(long)) {
      e.preventDefault()
      const box = e.currentTarget as HTMLTextAreaElement, end = box.selectionStart, last = pastes.find((p) => p.from + p.token.length === end && p.text === long)
      // Pasting the same again right after shows all of it, as in Claude Code.
      if (last && end === box.selectionEnd) unfold(last)
      else replace(end, box.selectionEnd, hold(kept(), long))
      return
    }
    const files = [...(e.clipboardData?.files ?? [])]
    if (!files.length || e.clipboardData?.types.includes('text/plain')) return
    e.preventDefault()
    void take(files)
  }
  /** Files can be dropped anywhere on the pane. */
  const drops: Attachment<HTMLElement> = (el) => {
    const pane = el.closest<HTMLElement>('.panel, section.pane') ?? el, has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => { if (has(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; dropping = true } }
    const out = (e: DragEvent) => { if (!pane.contains(e.relatedTarget as Node)) dropping = false }
    const drop = (e: DragEvent) => { dropping = false; if (!has(e)) return; e.preventDefault(); void take([...(e.dataTransfer?.items ?? [])].flatMap((i) => (i.kind === 'file' && !i.webkitGetAsEntry()?.isDirectory ? (i.getAsFile() ?? []) : []))); document.getElementById(`in-${session}`)?.focus() }
    pane.addEventListener('dragover', over); pane.addEventListener('dragleave', out); pane.addEventListener('drop', drop)
    return () => { pane.removeEventListener('dragover', over); pane.removeEventListener('dragleave', out); pane.removeEventListener('drop', drop) }
  }
  /** Earlier messages, for the arrow keys. `back` counts from the newest. */
  let back = $state(-1)
  const past = $derived([...new Set((s?.turns ?? []).filter((t) => t.role === 'user').map((t) => saidIn(t).trim()).filter(Boolean).reverse())])
  function recall(step: number) {
    if (back >= 0 && past[back] !== fill(text, store.pasted[session])) back = -1
    if ((back < 0 && (text || step < 0)) || back + step >= past.length) return false
    back += step
    store.drafts[session] = past[back] ?? ''
    hidden = true
    return true
  }
  let escaped = 0
  function send(now = false) {
    if (!ready) { if (now) store.sendNow(session); return }
    const all = fill(text.trim(), store.pasted[session]), pics = [...images]
    store.drafts[session] = ''
    delete store.pasted[session]
    delete store.pictures[session]
    back = -1
    // Last, because what can't be sent comes back to the box.
    store.send(session, all, pics, now)
  }
  function run(c: Command, enter = false) {
    document.getElementById(`in-${session}`)?.focus()
    if ('file' in c.run) {
      const box = document.getElementById(`in-${session}`) as HTMLTextAreaElement, from = caret - (at?.length ?? 0) - 1, name = /\s/.test(c.run.file) ? `@"${c.run.file}" ` : `@${c.run.file} `
      store.drafts[session] = text.slice(0, from) + name + text.slice(caret)
      caret = from + name.length
      void tick().then(() => { box.focus(); box.setSelectionRange(caret, caret) })
      return
    }
    if ('insert' in c.run) { store.drafts[session] = c.run.insert; hidden = true; return }
    // A name typed in full runs at once. One picked from the list waits, since it may take more words.
    if ('type' in c.run) { hidden = true; if (enter && text === c.name) send(); else store.drafts[session] = c.name; return }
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
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); run(hit, e.key === 'Enter'); return }
      if (e.key === 'Escape') { e.stopPropagation(); hidden = true; return }
    }
    const box = e.currentTarget as HTMLTextAreaElement
    if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); store.nextMode(session); return }
    if (e.key === 'b' && mod(e) && s?.canBack) { e.preventDefault(); store.driver?.background(session); return }
    if (e.key === 'Escape' && !store.peek && !store.panel && !store.over && !store.verify && !store.log) {
      if (s?.status === 'running' && store.driver) { e.preventDefault(); store.driver.stop(session); return }
      if (!text && !held && store.driver && s?.turns.length && !up) { if (Date.now() - escaped < 700) { escaped = 0; store.ownMenu(session, '/rewind') } else escaped = Date.now(); e.preventDefault(); return }
    }
    if (e.key === 'ArrowUp' && s?.waiting && !box.selectionStart && !box.selectionEnd && !e.shiftKey) { e.preventDefault(); store.takeBack(session); return }
    const whole = e.key === 'Backspace' && box.selectionStart === box.selectionEnd && pastes.find((p) => p.from + p.token.length === box.selectionStart)
    if (whole) { e.preventDefault(); replace(whole.from, whole.from + whole.token.length, ''); return }
    const plain = !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey
    if (plain && e.key === 'ArrowUp' && (back >= 0 || !box.selectionStart) && recall(1)) { e.preventDefault(); return }
    if (plain && e.key === 'ArrowDown' && back >= 0 && box.selectionStart === text.length && recall(-1)) { e.preventDefault(); return }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(mod(e)) }
  }
</script>

<div class={['composer', { dropping }]} {@attach drops}>
  {#if hits.length}
    <div class="slash scroll" transition:pop={{ y: 6, duration: 120 }} role="listbox" aria-label={at === undefined ? 'Commands' : 'Files'}>
      {#each hits as c, i}<button role="option" aria-selected={i === pick} class={{ on: i === pick }} {@attach (el) => { if (i === pick) el.scrollIntoView({ block: 'nearest' }) }} onpointermove={() => (pick = i)} onclick={() => run(c)}><b>{c.name}</b><span>{c.does}</span></button>{/each}
    </div>
  {/if}
  {#if images.length}
    <div class="imgs">{#each images as src, i}<button in:pop aria-label="Remove image {i + 1}" onclick={() => { URL.revokeObjectURL(src); store.pictures[session] = images.toSpliced(i, 1) }}><img {src} alt="Pasted {i + 1}" /></button>{/each}</div>
  {/if}
  {#if pastes.length}
    <div class="pastes">{#each pastes as p (p.from)}<details><summary><b>{p.token.slice(1, -1)}</b><i>{p.text.trim().split('\n')[0]}</i></summary><pre class="scroll">{p.text}</pre><button onclick={() => unfold(p)}>Edit in the message</button></details>{/each}</div>
  {/if}
  <div class="row">
    <textarea id="in-{session}" rows="1" aria-label="Message" placeholder={held || (s?.status === 'running' ? `Add a message while ${nameOf(s)} works` : session === prefs.manager ? 'Message the manager' : up ? (own(s!) ? 'Write to this session' : 'What should it do?') : 'Message, or / for commands')} value={text}
      oninput={(e) => { store.drafts[session] = e.currentTarget.value; pick = 0; hidden = false; caret = e.currentTarget.selectionStart }} onselect={(e) => (caret = e.currentTarget.selectionStart)} onkeydown={key} onpaste={paste} {@attach focus} {@attach grow}></textarea>
    {#if mode && !up}<button class="mode" title="Permission mode. Shift+Tab changes it." onclick={() => store.nextMode(session)}>{modeName}</button>{/if}
    {#if s?.canBack && !text}<button class="btn" title="Let the command run on while Claude continues ({keys('Ctrl B')})" onclick={() => store.driver?.background(session)}>Background</button>{/if}
    {#if store.driver && s?.status === 'running' && !text}<button class="btn" onclick={() => store.driver?.stop(session)}>Stop</button>{:else}<button class="btn go" disabled={!ready} title={s?.status === 'running' ? s.agent ? `Codex gets it when the reply is finished. ${keys('Ctrl Enter')} adds it to the work now.` : `Claude gets it after the current step. ${keys('Ctrl Enter')} doesn’t wait.` : undefined} onclick={() => send()}>Send</button>{/if}
  </div>
</div>

<style>
  .composer { position: relative; border: 1px solid var(--line); border-radius: calc(var(--r) + 4px); background: var(--panel); padding: 7px; font-size: 15px; transition: border-color .15s, box-shadow .15s; }
  .composer:focus-within { border-color: var(--dim); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
  .row { display: flex; align-items: flex-end; gap: 8px; }
  .dropping { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
  .composer { container-type: inline-size; } .mode { align-self: center; padding: 3px 8px; border-radius: 6px; font-size: 13px; color: var(--dim); white-space: nowrap; } .mode:hover { color: var(--ink); background: var(--soft); } @container (max-width: 330px) { .mode { display: none; } }
  textarea { flex: 1; min-width: 0; resize: none; border: 0; outline: 0; background: none; padding: 5px 8px; line-height: 1.5; field-sizing: content; max-height: 200px; }
  textarea::placeholder { color: var(--dim); opacity: 1; }
  .pastes { display: grid; gap: 6px; padding: 2px 4px 8px; } .pastes details { border: 1px solid var(--line); border-radius: 8px; font-size: 13px; min-width: 0; } .pastes summary { display: flex; align-items: baseline; gap: 9px; padding: 5px 10px; cursor: pointer; list-style: none; } .pastes b { flex: none; font-weight: 600; } .pastes i { min-width: 0; font: 12px/1.6 var(--mono); color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pastes pre { margin: 0; padding: 8px 10px; max-height: 220px; overflow: auto; border-block: 1px solid var(--line); font: 12px/1.6 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; } .pastes button { padding: 5px 10px; color: var(--dim); } .pastes button:hover { color: var(--ink); text-decoration: underline; }
  .imgs { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 4px 8px; }
  img { display: block; height: 60px; max-width: 140px; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
  .slash { position: absolute; left: -1px; right: -1px; bottom: calc(100% + 6px); max-height: 232px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 10px 30px rgb(0 0 0 / .16); padding: 5px; z-index: 4; }
  .slash button { display: flex; gap: 14px; width: 100%; text-align: left; padding: 6px 10px; border-radius: 6px; font-size: 14px; }
  .slash .on { background: var(--soft); } .slash b { font: 600 13.5px/1.6 var(--mono); min-width: 118px; } .slash span { color: var(--dim); }
</style>
