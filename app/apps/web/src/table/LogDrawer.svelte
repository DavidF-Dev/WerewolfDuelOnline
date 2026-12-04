<script lang="ts">
  import { untrack } from 'svelte';
  import type { Event, EventKind, Seat, Tiebreak } from '@wwd/engine';
  import { eventContext, type Localiser } from '@wwd/client-core';
  import { CHARACTERS, initiative } from '../cards.js';
  import AbilityLegend from '../components/AbilityLegend.svelte';
  import Button from '../components/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import Label from '../kit/Label.svelte';
  import RichText from '../kit/RichText.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { abilityText, characterLabel, logLine, logParts } from '../text.js';
  import RulesSheet from './RulesSheet.svelte';
  import { tableSettings } from './table-settings.js';

  interface Props {
    localiser: Localiser;
    events: Array<[number, Event]>;
    seat: Seat;
    /** The room's tiebreak rule; null until the referee has said which. */
    tiebreak: Tiebreak | null;
    /** Whether the log and rules sheet is shown. */
    open: boolean;
    /** Closes the sheet. */
    onclose: () => void;
    /** The event from which on nothing is read out yet, such as a showdown result not yet shown. */
    heldFrom?: number | null;
  }

  let { localiser: l, events, seat, tiebreak, open, onclose, heldFrom = null }: Props = $props();
  const settings = tableSettings();
  let rulesOpen = $state(false);
  // The full rules close with the log, so they never reopen by themselves with it.
  $effect(() => {
    if (!open) rulesOpen = false;
  });
  const uid = $props.id();

  // Events already held when the table opened are in the log but are not read out.
  const openedAt = untrack(() => events.at(-1)?.[0] ?? -1);

  /** The seat whose own command produced this event, if any. */
  function actor(kind: EventKind): Seat | null {
    if ('plan_submitted' in kind) return kind.plan_submitted.seat;
    if ('hourglasses_placed' in kind) return kind.hourglasses_placed.seat;
    if ('potion_target_chosen' in kind) return kind.potion_target_chosen.seat;
    if ('next_round_requested' in kind) return kind.next_round_requested.seat;
    if ('resigned' in kind) return kind.resigned.seat;
    return null;
  }

  /** The events read out so far, in order; each is read once. */
  let announcements = $state.raw<Array<[number, Event]>>([]);
  // The last event passed on to be read out, or passed over as this seat's own.
  let reached = openedAt;
  $effect.pre(() => {
    const ready = events.filter(([seq]) => seq > reached && (heldFrom === null || seq < heldFrom));
    const last = ready.at(-1);
    if (last === undefined) return;
    reached = last[0];
    const fresh = ready.filter(([, event]) => actor(event.kind) !== seat);
    if (fresh.length > 0) announcements = [...untrack(() => announcements), ...fresh];
  });
  // A change of language empties the log rather than reword it, which would read it all again.
  let wordedIn = untrack(() => l);
  $effect.pre(() => {
    if (l === wordedIn) return;
    wordedIn = l;
    announcements = [];
  });
</script>

<div
  class="visually-hidden"
  role="log"
  aria-live="polite"
  aria-label={l.t('announcer-label')}
  data-testid="announcer"
>
  {#each announcements as [seq, event] (seq)}
    <p>{logLine(l, event, seat, eventContext(events, seq))}</p>
  {/each}
</div>

{#if open}
  <Sheet
    title={l.t('drawer-summary')}
    closeLabel={l.t('sheet-close')}
    {onclose}
    testId="log-drawer"
    focusHeading
  >
    <section aria-labelledby="{uid}-log" data-testid="event-log">
      <Label as="h3" id="{uid}-log">{l.t('log-heading')}</Label>
      <ol class="log">
        {#each events as [seq, event] (seq)}
          <li data-testid="log-{seq}">
            <RichText parts={logParts(l, event, seat, eventContext(events, seq))} />
          </li>
        {/each}
      </ol>
    </section>
    <section aria-labelledby="{uid}-rules">
      <Label as="h3" id="{uid}-rules">{l.t('rules-heading')}</Label>
      <p data-testid="rules-order">
        {l.t('rules-order')}
        {#if tiebreak !== null}
          {l.t(`rules-tiebreak-${tiebreak.replaceAll('_', '-')}`)}
        {/if}
      </p>
      {#if settings.rulesHints}
        <p data-testid="rules-plan-hint">{l.t('hint-plan')}</p>
      {/if}
      <ul>
        {#each CHARACTERS as c (c)}
          <li>{characterLabel(l, c, initiative(c))}</li>
        {/each}
        <li>{l.t('card-fool-name', { ability: abilityText(l, 'fool') })}</li>
      </ul>
      <Button aria-haspopup="dialog" data-testid="full-rules" onclick={() => (rulesOpen = true)}
        >{l.t('drawer-full-rules')}<Icon name="chevron" /></Button
      >
    </section>
    <AbilityLegend localiser={l} />
  </Sheet>
  <RulesSheet localiser={l} open={rulesOpen} onclose={() => (rulesOpen = false)} />
{/if}

<style>
  p,
  ul,
  ol {
    margin: 0 0 0.5rem;
  }

  .log,
  ul {
    padding-left: 1.25rem;
  }
</style>
