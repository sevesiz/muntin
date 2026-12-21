<!-- Four small panes that light up in turn: something is working. Only opacity changes, so it costs next to nothing. -->
<script lang="ts"></script>

<i aria-hidden="true">{#each [0, 1, 3, 2] as n}<b style:--i={n}></b>{/each}</i>

<style>
  i { display: inline-grid; grid-template-columns: 4px 4px; gap: 2px; margin-right: 7px; vertical-align: 5px; margin-bottom: -5px; flex: none; }
  b { width: 4px; height: 4px; border-radius: 1px; background: var(--accent); opacity: .22; animation: lit 1.4s calc(var(--i) * .35s) infinite; }
  @keyframes lit { 0%, 24% { opacity: 1; } 50%, 100% { opacity: .22; } }
</style>
