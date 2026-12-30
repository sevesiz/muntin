<!-- Messages that were sent but not read yet. Until then they can be hurried, changed or dropped. -->
<script lang="ts">
  import { link, newKey, SILENT } from './link.svelte'
  let { id, list, may, onchange }: { id: string; list: string[]; may: boolean; onchange: () => void } = $props()
  let busy = $state(false), problem = $state('')
  /** Kept until the computer answers, so that a second try gets the same words. */
  let key = ''
  async function run(act: () => Promise<unknown>) {
    if (busy) return
    busy = true; problem = ''
    try { await act() } catch (x) { problem = x instanceof Error ? 'The computer doesn’t answer. Try again.' : String(x) }
    busy = false
    onchange()
  }
  const back = (keep: boolean) => run(async () => {
    key ||= newKey()
    // The computer has taken them out by then, so an answer that got lost on the way is asked for again.
    let got: { text: string; pictures: string[] } | undefined
    for (let i = 0; !got; i++) {
      try { got = await link.ask<{ text: string; pictures: string[] }>('back', { session: id, key }) } catch (x) {
        if (i > 15 || !(x instanceof Error || x === SILENT)) throw x
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    const { text, pictures } = got
    key = ''
    if (keep) { link.picture(id, [...link.again(pictures ?? []), ...(link.pics[id] ?? [])]); link.draft(id, [text, link.drafts[id]].filter(Boolean).join('\n\n')); document.querySelector('textarea')?.focus() }
  })
</script>

{#each list as q}<p class="queued">{q}<small>Sent, not read yet</small></p>{/each}
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
{#if may}<div class="acts">
  <button class="btn" disabled={busy} onclick={() => back(false)}>Cancel</button>
  <button class="btn" disabled={busy} onclick={() => back(true)}>Edit</button>
  <button class="btn" disabled={busy} onclick={() => run(() => link.ask('hurry', { session: id }))}>Send now</button>
</div>{/if}

<style>
  .queued { width: fit-content; max-width: 88%; margin: 0 0 16px auto; padding: 10px 14px; border: 1px dashed var(--line); border-radius: 14px 14px 4px 14px; white-space: pre-wrap; overflow-wrap: anywhere; } .queued small { display: block; margin-top: 4px; font-size: 13.5px; color: var(--dim); }
  .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin: -6px 0 18px; } .btn { min-height: 44px; padding: 0 15px; } .problem { margin: 0 0 14px; text-align: right; color: var(--del); font-size: 14.5px; }
</style>
