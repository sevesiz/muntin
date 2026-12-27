<script lang="ts">
  import { renderSVG } from 'uqr'
  import { ago } from '../phone'
  import { letAct, newCode, phone, removeDevice } from '../phone.svelte'
  import { onPhone, prefs, savePrefs } from '../settings.svelte'
  import { opener } from '../opener'
  let now = $state(Date.now())
  $effect(() => { const t = setInterval(() => { now = Date.now(); if (phone.url && now > phone.until) phone.url = '' }, 1000); return () => clearInterval(t) })
  const left = $derived(Math.min(5, Math.max(1, Math.ceil((phone.until - now) / 60_000))))
  const why: Record<string, string> = {
    missing: 'Tailscale isn’t installed on this computer. It is free for personal use, and connects your own devices to each other.',
    off: 'Tailscale isn’t connected. Open it and sign in. Muntin tries again by itself.', busy: 'Another Muntin window already does this.',
  }
</script>

<label class="row chk"><span><span>Use Muntin from your phone<small>A page on this computer shows your sessions. Only devices in your own Tailscale network can reach it, and only those you add here can read it. Muntin has to be open, and the computer on.</small></span></span><input id="set-phone" type="checkbox" checked={prefs.phone} onchange={(e) => { prefs.phone = e.currentTarget.checked; savePrefs(); onPhone.run() }} /></label>
{#if prefs.phone}
  {#if phone.error}
    <p>{why[phone.error] ?? `It couldn’t start. ${phone.error}`} {#if phone.error === 'missing'}<button class="link" onclick={() => opener.link('https://tailscale.com/download')}>Get Tailscale</button>{/if}</p>
  {:else if phone.running}
    <div class="add">
      {#if phone.url}
        <!-- The code is made here from an address that Muntin wrote. -->
        <div class="qr" role="img" aria-label="QR code with the address for your phone">{@html renderSVG(phone.url, { border: 2 })}</div>
        <div><h3>Scan this with your phone’s camera</h3><p>Tailscale has to be on there too, with the same account. The code works once, for {left} more {left === 1 ? 'minute' : 'minutes'}.</p><p>Or open <b class="address">{phone.url.split('/#')[0]}</b> there, and type <b class="address">{phone.url.split('=')[1]}</b></p></div>
      {:else}
        <button class="btn go" onclick={() => newCode()}>Add a phone</button>
      {/if}
    </div>
    {#each phone.devices as d (d.id)}
      <div class="row"><span class="who">{d.name}<small>{now - d.used < 60_000 ? 'Here now' : `Last here ${ago(d.used, now)} ago`}{d.push ? ', gets notifications' : ''}</small></span><label class="act"><input type="checkbox" checked={d.act} onchange={(e) => letAct(d.id, e.currentTarget.checked)} />Reply and allow</label><button class="btn" onclick={() => removeDevice(d.id)}>Remove</button></div>
    {:else}<p>No phone has been added yet.</p>{/each}
    <p>A phone can read conversations, and open files that they name. With <b>Reply and allow</b> it can also send messages, answer questions and allow what a session asks for. That runs commands on this computer, so turn it on only for a phone that locks itself.</p>
    <label class="row chk"><span><span>Notify your phone<small>When a session waits for you, also while the page is closed. For this, Tailscale gets a certificate for this computer’s name{#if phone.name}, <b class="address">{phone.name}</b>{/if}. Certificates are listed in public, so <b>anyone can see that name, for good</b>. The page itself stays in your own network.</small></span></span><input id="set-phone-alerts" type="checkbox" checked={prefs.phoneAlerts} onchange={(e) => { prefs.phoneAlerts = e.currentTarget.checked; savePrefs(); onPhone.run() }} /></label>
    {#if prefs.phoneAlerts}
      {#if phone.getting}<p role="status">Getting the certificate. This can take a minute.</p>
      {:else if phone.secureError === 'nohttps'}<p>Certificates are off in your Tailscale network. Turn on <b>HTTPS Certificates</b> on its DNS page, and Muntin goes on by itself. <button class="link" onclick={() => opener.link('https://console.tailscale.com/admin/dns')}>Open the DNS page</button></p>
      {:else if phone.secureError}<p>That didn’t work, and Muntin tries again later. {phone.secureError}</p>
      {:else if phone.secure}<p>Ready. Add your phone once more with a new code, so that it opens the secure page, and turn on notifications there with the bell. You can then remove its old entry.</p>{/if}
    {/if}
  {:else}<p>Starting</p>{/if}
{/if}

<style>
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 12px 0; border-bottom: 1px solid var(--line); font-weight: 500; } .chk { margin-top: 26px; cursor: pointer; } .chk input { width: 18px; height: 18px; flex: none; accent-color: var(--accent); }
  small, p { display: block; font-weight: 420; font-size: 13.5px; line-height: 1.45; color: var(--dim); max-width: 52ch; } p { margin: 14px 0 0; }
  .add { display: flex; flex-wrap: wrap; gap: 20px; align-items: center; padding: 16px 0; border-bottom: 1px solid var(--line); } .add > div:last-child { flex: 1; min-width: 200px; }
  /* Cameras expect dark on light, in the dark theme too. */
  .qr { width: 190px; height: 190px; border-radius: 10px; overflow: hidden; background: #fff; border: 1px solid var(--line); } .qr :global(svg) { display: block; width: 100%; height: 100%; }
  h3 { margin: 0; font-size: 15px; } .add p { margin-top: 6px; } .address { font-family: var(--mono); } .who { flex: 1; overflow-wrap: anywhere; } .act { display: flex; align-items: center; gap: 8px; cursor: pointer; } .act input { width: 16px; height: 16px; accent-color: var(--accent); }
  .link { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; font-size: inherit; }
</style>
