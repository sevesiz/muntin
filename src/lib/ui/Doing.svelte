<!-- What a session is doing now: the last thing Claude said, then the work since. -->
<script lang="ts">
  import { activity } from '../activity'
  import type { Session } from '../types'
  let { s, lines = 4, clamp = 3 }: { s: Session; lines?: number; clamp?: number } = $props()
  const now = $derived(activity(s, lines))
</script>

<div class="doing">
  <p style:-webkit-line-clamp={clamp}>{now.said || (s.status === 'running' ? 'Getting started' : 'Nothing said yet')}</p>
  {#if now.log.length}
    <ul>{#each now.log as l, i (i)}<li class={{ live: l.state === 'Running', bad: l.state === 'Failed' }}><b>{l.name}</b><span class="arg">{l.arg}</span><i>{l.state}</i></li>{/each}</ul>
  {/if}
</div>

<style>
  .doing { display: grid; gap: 6px; font-size: 14px; line-height: 1.45; }
  p { margin: 0; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 1px; font-size: 12.5px; color: var(--dim); }
  li { display: flex; gap: 7px; } b { font-weight: 600; flex: none; } i { font-style: normal; margin-left: auto; white-space: nowrap; flex: none; }
  .arg { font: 12px/1.65 var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .live { color: var(--ink); } .live i { animation: p 1.6s ease-in-out infinite; } .bad i { color: var(--del); }
  @keyframes p { 50% { opacity: .45; } }
</style>
