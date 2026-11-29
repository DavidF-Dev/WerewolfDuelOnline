<script lang="ts">
  import type { Character } from '@wwd/engine';
  import type { Localiser } from '@wwd/client-core';
  import { faction, initiative as printedInitiative, pillsOf } from '../cards.js';
  import { cardText, characterLabel, characterName } from '../text.js';
  import CardButton, { type CardMode, type CardSize, type CardState } from './CardButton.svelte';

  interface Props {
    localiser: Localiser;
    character: Character;
    /** The initiative to show; defaults to the printed one. */
    initiative?: number;
    size?: CardSize;
    state?: CardState;
    /** Why the card can't be chosen: announced while it is disabled, and shown on focus or a tap. */
    reason?: string;
    /** The ids of elements outside the card that also describe it. */
    describedBy?: string;
    /** What the card is: `choose` when it has `onselect`, else `preview`, by default. */
    mode?: CardMode;
    onselect?: () => void;
    /** Whether choosing the card toggles it on and off, rather than acting at once. */
    toggle?: boolean;
    testId?: string;
  }

  let {
    localiser: l,
    character,
    initiative,
    size,
    state,
    reason,
    describedBy,
    mode,
    onselect,
    toggle,
    testId,
  }: Props = $props();
  const shown = $derived(initiative ?? printedInitiative(character));
</script>

<CardButton
  label={characterLabel(l, character, shown)}
  name={characterName(l, character)}
  faction={faction(character)}
  initiative={shown}
  art={character}
  pills={pillsOf(character)}
  text={cardText(l, { character })}
  {size}
  {state}
  {reason}
  {describedBy}
  {mode}
  {onselect}
  {toggle}
  {testId}
/>
