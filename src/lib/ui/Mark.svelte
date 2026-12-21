<!-- The logo: panes of different sizes with one lit. The light moves on while sessions work. Same shape as src-tauri/icons/mark-*.svg. -->
<script lang="ts">
  let { size = 20, busy = false, wait = false }: { size?: number; busy?: boolean; wait?: boolean } = $props()
  const panes = [[12, 12, 23, 25], [40, 12, 12, 25], [40, 42, 12, 10], [12, 42, 23, 10]] as const
</script>

<svg class={{ busy, wait }} width={size} height={size} viewBox={size < 32 ? '10 10 44 44' : '0 0 64 64'} aria-hidden="true">
  <!-- Too small to show its tile, the logo is only the panes. -->
  {#if size >= 32}<rect class="tile" x="1" y="1" width="62" height="62" rx="15" stroke-width="1.5" />{/if}
  {#each panes as [x, y, width, height], i}
    <rect class="pane" {x} {y} {width} {height} rx="3" />
    <rect class={['lit', { home: i === 1 }]} style:--i={i} {x} {y} {width} {height} rx="3" />
  {/each}
</svg>

<style>
  svg { display: block; flex: none; }
  .tile { fill: light-dark(#fff, #171b25); stroke: light-dark(#d9dce4, #171b25); }
  .pane { fill: light-dark(#1d2433, #e9ecf3); }
  .lit { fill: light-dark(#2f6bff, #6f9bff); opacity: 0; transition: fill .3s, opacity .3s; } .home { opacity: 1; }
  .wait .lit { fill: var(--wait); }
  .busy:not(.wait) .lit { animation: round 3.2s calc(var(--i) * .8s - .8s) infinite both; }
  @keyframes round { 0%, 22% { opacity: 1; } 28%, 94% { opacity: 0; } }
</style>
