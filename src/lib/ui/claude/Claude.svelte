<!-- The window that belongs to a command. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { store } from '../../store.svelte'
  import Export from './Export.svelte'
  import Facts from './Facts.svelte'
  import Mcp from './Mcp.svelte'
  import Model from './Model.svelte'
  import Plugins from './Plugins.svelte'
  import Rules from './Rules.svelte'
  import Skills from './Skills.svelte'
  const { id, view = 'status' } = untrack(() => store.menu!)
</script>

{#if view === 'model'}<Model {id} />{:else if view === 'mcp'}<Mcp {id} />{:else if view === 'plugins'}<Plugins {id} />{:else if view === 'skills'}<Skills {id} />{:else if view === 'rules'}<Rules {id} />{:else if view === 'export'}<Export {id} />{:else}<Facts {id} {view} />{/if}
