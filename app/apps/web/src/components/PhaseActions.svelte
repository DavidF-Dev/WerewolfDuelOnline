<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import type { Command } from '@wwd/engine';
  import type { Localiser } from '@wwd/client-core';
  import type { HostedAction } from '../table/primary.svelte.js';
  import { commandLabel } from '../text.js';
  import { FIRST_ANNOUNCEMENT_MS, spokenText } from '../kit/announce.js';
  import Spinner from '../kit/Spinner.svelte';
  import Button from './Button.svelte';

  interface Props {
    localiser: Localiser;
    /** A line shown before the instruction, inside the region, such as the phase's step. */
    lead?: Snippet;
    legal: Command[];
    /** The one-line instruction for the current phase. */
    instruction: string;
    /** Whether `instruction` says this seat waits for the opponent, which shows a spinner after it. */
    waiting?: boolean;
    /** Rich content shown in place of `instruction`, handed over by a phase panel. */
    hostedInstruction?: Snippet | null;
    /** A second line explaining the rule behind this phase. */
    hint?: string | null;
    onCommand: (cmd: Command) => void;
    /** Changes whenever the referee reports a problem, which frees a sent command for a retry. */
    errorCount?: number;
    /** Primary actions handed over by the phase panels, shown before the commands offered here. */
    hosted?: readonly HostedAction[];
    /** Holds back reading out a changed instruction until this is false again. */
    quiet?: boolean;
    /** Reads out the instruction shown first, too, rather than only its changes. */
    announceFirst?: boolean;
  }

  let {
    localiser: l,
    lead,
    legal,
    instruction,
    waiting = false,
    hostedInstruction = null,
    hint = null,
    onCommand,
    errorCount = 0,
    hosted = [],
    quiet = false,
    announceFirst = false,
  }: Props = $props();
  const uid = $props.id();

  let instructionPart = $state<HTMLElement>();
  /** The instruction as last read out, or as first shown; null until it has been looked at. */
  let spoken: string | null = null;
  let announced = $state('');
  // Whether focus has moved to the instruction since it was last looked at.
  let focusArrived = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Reads out the instruction when it has changed since it was last read, unless focus has just
   * moved to it, which reads it already. A copy no longer current is cleared, so it is not read twice.
   */
  function check(): void {
    timer = undefined;
    const arrived = focusArrived;
    focusArrived = false;
    const part = instructionPart;
    if (part === undefined) return;
    const text = spokenText(part);
    if (spoken === null && !announceFirst) {
      spoken = text;
      return;
    }
    if (arrived) {
      spoken = text;
      announced = '';
      return;
    }
    if (text === spoken) return;
    if (quiet) {
      announced = '';
      return;
    }
    spoken = text;
    announced = text;
  }

  function onInstructionFocus(): void {
    focusArrived = true;
    schedule();
  }

  // Waits for the changes of one update to settle, and for any focus that moves with them.
  function schedule(): void {
    timer ??= setTimeout(check, spoken === null ? FIRST_ANNOUNCEMENT_MS : 0);
  }

  $effect(() => {
    const part = instructionPart;
    if (part === undefined) return;
    untrack(schedule);
    const watch = new MutationObserver(schedule);
    watch.observe(part, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      clearTimeout(timer);
      timer = undefined;
    };
  });

  $effect(() => {
    if (!quiet) untrack(schedule);
  });

  const actions = $derived(legal.filter((cmd): cmd is 'next_round' => cmd === 'next_round'));

  // One command per offer: the buttons stay inert until a new legal list or a reported problem.
  let sentFor = $state.raw<{ legal: Command[]; errorCount: number } | null>(null);
  const sent = $derived(sentFor?.legal === legal && sentFor.errorCount === errorCount);

  function send(cmd: Command): void {
    if (sent) return;
    sentFor = { legal, errorCount };
    onCommand(cmd);
  }
</script>

<section aria-labelledby="{uid}-heading" data-testid="phase-actions">
  <h2 id="{uid}-heading" class="visually-hidden">{l.t('actions-heading')}</h2>
  {@render lead?.()}
  <p
    class="instruction"
    tabindex="-1"
    data-testid="phase-instruction"
    bind:this={instructionPart}
    onfocus={onInstructionFocus}
  >
    {#if hostedInstruction === null}{instruction}{#if waiting}<Spinner
        />{/if}{:else}{@render hostedInstruction()}{/if}
  </p>
  <p class="live visually-hidden" role="status" data-testid="phase-announcement">{announced}</p>
  {#if hint !== null}
    <p class="note" data-testid="phase-hint">{hint}</p>
  {/if}
  {#if hosted.length + actions.length > 0}
    <ul class="actions">
      {#each hosted as { id, action } (id)}
        {@const shown = action()}
        <li>{@render shown()}</li>
      {/each}
      {#each actions as cmd (cmd)}
        <li>
          <Button
            variant="primary"
            aria-disabled={sent}
            data-testid="action-next-round"
            fit
            onclick={() => send(cmd)}>{commandLabel(l, cmd)}</Button
          >
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .instruction {
    font-weight: 600;
    margin: 0;
  }

  /* Its margin would reach below the page, though the copy itself is hidden. */
  .live {
    margin: 0;
  }

  .instruction:focus:not(:focus-visible) {
    outline: none;
  }

  .note {
    color: var(--muted);
    font-size: 0.75rem;
    margin: 2px 0 0;
  }

  .actions {
    display: flex;
    gap: 8px;
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
  }

  .actions li {
    flex: 1 1 0;
    margin: 0;
    min-width: 0;
  }
</style>
