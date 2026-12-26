<!-- Signing in to Codex. Codex makes the page and keeps the account; Muntin only opens the page. -->
<script lang="ts">
  import { codexAccount } from '../codex.svelte'
  import { store } from '../store.svelte'
  const c = $derived(store.codex), l = $derived(c.login)
  let copied = $state(false)
  const copy = async (code: string) => { await navigator.clipboard.writeText(code); copied = true; setTimeout(() => (copied = false), 1500) }
</script>

<div class="in" role="status">
  {#if l?.starting}<span>Asking Codex for the sign-in page</span><button class="btn" onclick={() => codexAccount.cancel()}>Cancel</button>
  {:else if l?.url}
    {#if l.code}<span>Enter this code on the page that opened, in any browser: <b class="code">{l.code}</b><small>{l.instead ? 'The usual way needs a port that this computer keeps for something else. ' : ''}Only enter it on <span class="url">{l.url}</span>, and don’t give it to anyone.</small></span>
    {:else}<span>Finish signing in in your browser. This goes away when you’re done.</span>{/if}
    <span class="acts">{#if l.code}<button class="btn" onclick={() => copy(l.code)}>{copied ? 'Copied' : 'Copy code'}</button>{:else}<button class="btn" onclick={() => codexAccount.signIn(true)}>Use a code instead</button>{/if}
      <button class="btn" onclick={() => codexAccount.open()}>Open the page again</button><button class="btn" onclick={() => codexAccount.cancel()}>Cancel</button></span>
  {:else}
    <span>{#if l?.error}<b class="bad">{l.error}</b> {/if}{c.expired ? 'Codex needs you to sign in again.' : 'Codex is signed out. Sign in with your ChatGPT account to send messages.'}</span>
    <button class="btn go" onclick={() => codexAccount.signIn()}>{l?.error ? 'Try again' : 'Sign in with ChatGPT'}</button>
  {/if}
</div>

<style>
  .in { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; margin-bottom: 8px; padding: 10px 14px; border-radius: calc(var(--r) + 4px); background: var(--soft); font-size: 14px; color: var(--dim); }
  .in > :first-child { flex: 1 1 260px; } .acts { display: flex; flex-wrap: wrap; gap: 8px; }
  .code { display: inline-block; font: 650 17px var(--mono); letter-spacing: .06em; color: var(--ink); user-select: all; } small { display: block; margin-top: 3px; font-size: 13px; } .url { overflow-wrap: anywhere; } .bad { color: var(--del); font-weight: 600; }
</style>
