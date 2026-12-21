<script lang="ts">
  import { call } from '../files.svelte'
  import { readDiff } from '../gitdiff'
  import { store } from '../store.svelte'
  import type { ChangesCell } from '../types'
  import Blocks from './Blocks.svelte'
  let { cell }: { cell: ChangesCell } = $props()
  let got = $state.raw<Awaited<ReturnType<typeof load>>>()
  let failed = $state('')
  const load = () => call('git_changes', { folder: cell.folder })
  const files = $derived(got ? readDiff(got.diff) : [])
  $effect(() => {
    let last = '', stopped = false
    const run = async () => {
      if (stopped) return
      if (!document.hidden) await load().then((g) => { const now = JSON.stringify(g); failed = ''; if (now !== last && !stopped) { last = now; got = g } }, (e) => { failed = String(e) })
      setTimeout(run, 4000)
    }
    void run()
    return () => { stopped = true }
  })
</script>

<div class="scroll body">
  {#if failed}<p>{failed}</p>
  {:else if !got}<p>Reading changes</p>
  {:else if !got.repo}<p>{cell.folder} isn’t a Git repository.</p>
  {:else}
    <p>{got.branch || 'No branch'}: {files.length + got.untracked.length || 'no'} changed {files.length + got.untracked.length === 1 ? 'file' : 'files'} since the last commit</p>
    {#each files as f (f.file)}
      {#if f.lines.length}<Blocks blocks={[f]} session="" folder={f.note === 'Deleted' ? undefined : cell.folder} note={f.note} />
      {:else}<p class="one"><code>{f.file}</code> {f.note ?? 'Mode changed'}</p>{/if}
    {/each}
    {#if got.cut}<p>The rest is too long to show here.</p>{/if}
    {#if got.untracked.length}
      <h3>New files, not added to Git</h3>
      {#each got.untracked as f (f)}<button onclick={() => store.openFile(cell.folder, f)}>{f}</button>{/each}
    {/if}
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 6px 16px 16px; margin: 0; }
  p { margin: 0 0 12px; font-size: 14px; color: var(--dim); } h3 { font-size: 14px; margin: 18px 0 6px; }
  code, button { font: 13px/1.7 var(--mono); } button { display: block; text-align: left; overflow-wrap: anywhere; } button:hover { text-decoration: underline; }
</style>
