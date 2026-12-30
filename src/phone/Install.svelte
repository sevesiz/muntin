<!-- How to get Muntin onto the Home Screen of this phone. -->
<script lang="ts">
  import Drawer from './Drawer.svelte'
  import { install, iPhone } from './installer.svelte'
  let { onclose }: { onclose: () => void } = $props()
</script>

<Drawer title="Install as an app" {onclose}>
  <p>Muntin then has its own icon and opens apart from the browser, so your other pages stay where they are.</p>
  {#if iPhone}
    <ol><li>In Safari, tap Share, then <b>Add to Home Screen</b>.</li><li>Open Muntin from there.</li></ol>
  {:else if !isSecureContext}
    <p>This needs a secure page. On the computer, open Settings > Phone and turn on <b>Notify your phone</b>. Then choose <b>Add a phone</b> there, and scan the new code with this phone.</p>
  {:else if install.offer}<button class="btn go" onclick={async () => { if (await install.ask()) onclose() }}>Install</button>
  {:else}
    <ol><li>Open the menu of the browser. In Chrome, it is <b>⋮</b> at the top.</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li><li>Open Muntin from its new icon.</li></ol>
  {/if}
  <p class="dim">If it asks for a code, choose <b>Add a phone</b> on the computer, in Settings > Phone, and type the code.</p>
</Drawer>

<style>
  p { margin: 0; } .dim { font-size: 14.5px; color: var(--dim); } ol { margin: 0; padding-left: 22px; display: grid; gap: 8px; }
</style>
