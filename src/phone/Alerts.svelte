<script lang="ts">
  import Drawer from './Drawer.svelte'
  import { alerts } from './notifier.svelte'
  import { install } from './installer.svelte'
  let { onclose, oninstall }: { onclose: () => void; oninstall: () => void } = $props()
  $effect(() => { void alerts.look() })
</script>

<Drawer title="Notifications" {onclose}>
  {#if alerts.state === 'http'}
    <p>Browsers allow notifications only on a secure page. On the computer, open Settings > Phone and turn on <b>Notify your phone</b>. Then choose <b>Add a phone</b> there, and scan the new code with this phone.</p>
  {:else if alerts.state === 'home'}
    <p>An iPhone notifies you only for pages on its Home Screen.</p>
    <ol><li>In Safari, tap Share, then <b>Add to Home Screen</b>.</li><li>Open Muntin from there.</li><li>If it asks for a code, choose <b>Add a phone</b> on the computer, in Settings > Phone, and type the code.</li><li>Come back to this page.</li></ol>
  {:else if alerts.state === 'none'}<p>This browser has no notifications for web pages. Try Chrome, Firefox, or Safari on iOS 16.4 or later.</p>
  {:else if alerts.state === 'denied'}<p>This phone blocks notifications from Muntin. Allow them in the settings of the browser, or on an iPhone in Settings > Notifications, and come back.</p>
  {:else}
    <p>When a session waits for you, this phone tells you, also while this page is closed. If you are at the computer and answer within a few seconds, it stays quiet.</p>
    {#if alerts.state === 'on'}
      <label><input type="checkbox" checked={alerts.done} disabled={alerts.busy} onchange={(e) => alerts.alsoDone(e.currentTarget.checked)} />Also when a session is done</label>
      <div><button class="btn" disabled={alerts.busy} onclick={() => alerts.test()}>Send a test</button><button class="btn" disabled={alerts.busy} onclick={() => alerts.turnOff()}>Turn off</button></div>
    {:else}<button class="btn go" disabled={alerts.busy} onclick={() => alerts.turnOn()}>Turn on</button>{/if}
    <p class="dim">A notification says which session it is and what it waits for in a few words, not what is in the conversation. The service of your browser’s maker carries it, encrypted.</p>
  {/if}
  {#if alerts.problem}<p class="bad" role="alert">{alerts.problem}</p>{/if}
  {#if install.possible && alerts.state !== 'home'}<button class="btn" onclick={oninstall}>Install as an app</button>{/if}
</Drawer>

<style>
  p { margin: 0; } .dim { font-size: 14.5px; color: var(--dim); } .bad { color: var(--del); } ol { margin: 0; padding-left: 22px; display: grid; gap: 8px; }
  label { display: flex; align-items: center; gap: 12px; min-height: 48px; font-weight: 600; } input { width: 20px; height: 20px; accent-color: var(--accent); } div { display: flex; flex-wrap: wrap; gap: 10px; } div .btn { flex: 1 1 130px; }
</style>
