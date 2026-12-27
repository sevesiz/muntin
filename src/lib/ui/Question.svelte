<!-- Claude's own questions, answered here instead of in the terminal. -->
<script lang="ts">
  import { untrack } from 'svelte'
  import { NO_ANSWER } from '../phone'
  import { store } from '../store.svelte'
  import { nameOf, type Question } from '../types'
  import Questions from './Questions.svelte'
  let { questions, session }: { questions: Question[]; session: string } = $props()
  const key = $props.id()
  /** Kept while the question is open, so enlarging the pane doesn't lose it. */
  const id = untrack(() => store.get(session)?.ask?.request ?? key)
  untrack(() => { store.partial[id] ??= { picked: {}, other: {}, own: {}, change: '' } })
  const kept = untrack(() => store.partial[id]!)
</script>

<Questions {questions} {kept} who={nameOf(store.get(session))} onanswer={(answers) => store.respond(session, answers ? { answers } : { no: NO_ANSWER })} />
