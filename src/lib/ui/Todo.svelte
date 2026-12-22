<!-- Work to hand out later. Starting an item opens a session with it as the first message. -->
<script lang="ts">
  import { prefs, savePrefs } from '../settings.svelte'
  import { store } from '../store.svelte'
  import { base, type Todo } from '../types'
  import { flip } from 'svelte/animate'
  import { glide, pop } from '../motion'
  import Icon from './Icon.svelte'
  import Status from './Status.svelte'
  let text = $state('')
  const folder = $derived(store.current?.folder ?? prefs.todos.at(-1)?.folder ?? store.sessions[0]?.folder)
  const folders = $derived([...new Set(prefs.todos.map((t) => t.folder))].sort((a, b) => Number(b === folder) - Number(a === folder)))
  function add(e: SubmitEvent) {
    e.preventDefault()
    if (!text.trim() || !folder) return
    prefs.todos.push({ id: crypto.randomUUID(), folder, text: text.trim(), done: false })
    text = ''
    savePrefs()
  }
  const drop = (t: Todo) => { prefs.todos = prefs.todos.filter((x) => x.id !== t.id); savePrefs() }
</script>

{#if folder}<form onsubmit={add}><input class="field" id="todo-new" aria-label="New to-do" placeholder="Add to {base(folder)}" bind:value={text} /><button class="btn" disabled={!text.trim()}>Add</button></form>{:else}<p>Open a session first. To-dos belong to its folder.</p>{/if}
{#each folders as f (f)}
  <h3 title={f}>{base(f)}</h3>
  {#each prefs.todos.filter((t) => t.folder === f) as t (t.id)}
    {const s = $derived(t.session ? store.get(t.session) : undefined)}
    <div class={['item', { done: t.done }]} animate:flip={glide()} transition:pop={{ y: 4 }}>
      <input type="checkbox" aria-label="Done: {t.text}" checked={t.done} onchange={() => { t.done = !t.done; savePrefs() }} />
      <span><s>{t.text}</s></span>
      {#if s}<Status {s} /><button class="btn" onclick={() => store.openPeek({ kind: 'session', id: s.id }, true)}>Open</button>
      {:else if !t.done}<button class="btn" disabled={!store.driver} onclick={() => store.startTodo(t)}>Start</button>{/if}
      <button class="icon" aria-label="Delete {t.text}" onclick={() => drop(t)}><Icon name="close" /></button>
    </div>
  {/each}
{/each}

<style>
  form { display: flex; gap: 8px; } .field { flex: 1; } h3 { margin: 18px 0 4px; font-size: 14px; } p { margin: 0; color: var(--dim); }
  .item { display: flex; align-items: center; gap: 10px; min-height: 42px; border-bottom: 1px solid var(--line); } .item span { flex: 1; overflow-wrap: anywhere; } .done span { color: var(--dim); }
  s { text-decoration: none; background: linear-gradient(currentColor, currentColor) 0 55% / 0 1px no-repeat; transition: background-size .25s; } .done s { background-size: 100% 1px; }
  .item input { width: 17px; height: 17px; flex: none; accent-color: var(--accent); } .item .btn { min-height: 28px; font-size: 13px; } .item > :global(span:nth-of-type(2)) { flex: none; }
</style>
