<!-- The logo: a window whose glazing bars form an M, in the colours of the current theme. Keep it the same as src-tauri/icons/mark-light.svg and mark-dark.svg. -->
<script lang="ts">
  let { size = 20 }: { size?: number } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
  <rect class="tile" x="1" y="1" width="62" height="62" rx="15" stroke-width="1.5" />
  <path class="lit" d="M18 14h28L32 31z" />
  <path class="pane" d="M18 27l14 17 14-17v24H18z" />
  <path class="bars" d="M15 50V15l17 20 17-20v35" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
</svg>

<style>
  svg { display: block; flex: none; }
  .tile { fill: light-dark(#fff, #151b3a); stroke: light-dark(#d9deec, #151b3a); }
  .lit { fill: #ffb84d; }
  .pane { fill: light-dark(#c6d1ff, #4c66e8); }
  .bars { stroke: light-dark(#1b2559, #f4f6ff); }
</style>
