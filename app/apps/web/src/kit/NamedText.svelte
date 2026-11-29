<script lang="ts">
  import type { Localiser } from '@wwd/client-core';
  import { nameRuns } from '../text.js';

  interface Props {
    localiser: Localiser;
    /** A message that may hold the game's or the publisher's name. */
    text: string;
  }

  let { localiser: l, text }: Props = $props();
</script>

{#each nameRuns(l, text) as run, i (i)}{#if run.english}<span lang="en">{run.text}</span
    >{:else}{run.text}{/if}{/each}
