<script lang="ts">
  const live = '__TAURI_INTERNALS__' in window
  const act = async (what: 'minimize' | 'toggleMaximize' | 'close') => { if (live) await (await import('@tauri-apps/api/window')).getCurrentWindow()[what]() }
</script>

<div>
  <button aria-label="Minimize" onclick={() => act('minimize')}><svg viewBox="0 0 10 10"><path d="M0 5h10" /></svg></button>
  <button aria-label="Maximize" onclick={() => act('toggleMaximize')}><svg viewBox="0 0 10 10"><path d="M.5.5h9v9h-9z" /></svg></button>
  <button aria-label="Close" onclick={() => act('close')}><svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" /></svg></button>
</div>

<style>
  div { display: flex; align-self: stretch; flex: none; }
  button { width: 44px; display: grid; place-items: center; }
  button:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
  button:last-child:hover { background: #c42b1c; color: #fff; }
  svg { width: 10px; height: 10px; fill: none; stroke: currentColor; }
</style>
