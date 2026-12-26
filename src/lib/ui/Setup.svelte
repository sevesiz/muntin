<script lang="ts">
  import { mac } from '../system'
  import { about, store } from '../store.svelte'
</script>

{#if about.missing}
  <div class="setup" role="status">
    <p><b>Claude Code isn’t installed.</b> You can read your sessions, but not send messages. Install runs Anthropic’s installer in a {mac ? 'Terminal' : 'PowerShell'} window. Muntin continues when it finishes.</p>
    <button class="btn go" onclick={() => store.driver?.install()}>Install</button>
    <button class="btn" onclick={() => store.driver?.link('https://code.claude.com/docs/en/setup')}>Other ways to install</button>
  </div>
{/if}

<style>
  .setup { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--soft); font-size: 14.5px; }
  p { flex: 1 1 320px; margin: 0; }
</style>
