<script lang="ts">
  import Markdown from '../lib/ui/Markdown.svelte'
  import type { Want } from '../lib/phone'
  let { want }: { want: Want } = $props()
  const head = { command: 'Asks for permission', question: 'Asks you', plan: 'Has a plan', other: 'Waits for you' }
</script>

<section>
  <h3>{head[want.kind]}</h3>
  {#if want.kind === 'command'}<code>{want.text}</code>{#if want.why}<p class="dim">{want.why}</p>{/if}
  {:else if want.kind === 'plan'}<div class="plan"><Markdown text={want.text} /></div>
  {:else}<p>{want.text}</p>{#if want.options?.length}<ul>{#each want.options as o}<li>{o}</li>{/each}</ul>{/if}{/if}
  <p class="dim">Answer it on the computer.</p>
</section>

<style>
  section { padding: 14px 16px; border: 1.5px solid var(--wait); border-radius: 14px; background: var(--panel); } h3 { margin: 0 0 5px; font-size: 14.5px; color: var(--wait); } p { margin: 0; overflow-wrap: anywhere; white-space: pre-line; } .dim { margin-top: 8px; font-size: 14.5px; color: var(--dim); }
  code { display: block; font: 15px/1.5 var(--mono); overflow-wrap: anywhere; white-space: pre-wrap; max-height: 40dvh; overflow-y: auto; } .plan { max-height: 46dvh; overflow-y: auto; font-size: 15px; } ul { margin: 8px 0 0; padding-left: 20px; }
</style>
