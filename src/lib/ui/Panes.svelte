<!-- Four small panes that light up in turn: something is working. -->
<script lang="ts">
  import { beat } from '../motion'
  const at = $derived(beat() % 4)
</script>

<i aria-hidden="true">{#each [0, 1, 3, 2] as n}<b class={{ on: n === at, was: n === (at + 3) % 4 }}></b>{/each}</i>

<style>
  i { display: inline-grid; grid-template-columns: 4px 4px; gap: 2px; margin-right: 7px; vertical-align: 5px; margin-bottom: -5px; flex: none; }
  b { width: 4px; height: 4px; border-radius: 1px; background: var(--accent); opacity: .22; }
  .was { opacity: .55; } .on { opacity: 1; }
</style>
