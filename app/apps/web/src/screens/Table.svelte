<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import type { Command, Seat } from '@wwd/engine';
  import { plainText, type GameClientState, type Localiser } from '@wwd/client-core';
  import Screen from '../components/Screen.svelte';
  import UnofficialNotice from '../components/UnofficialNotice.svelte';
  import { FIRST_ANNOUNCEMENT_MS } from '../kit/announce.js';
  import IconButton from '../kit/IconButton.svelte';
  import { focusByApp } from '../kit/roving.js';
  import GameMenu from '../table/GameMenu.svelte';
  import GameOver from '../table/GameOver.svelte';
  import HandFan from '../table/HandFan.svelte';
  import LogDrawer from '../table/LogDrawer.svelte';
  import MyArea from '../table/MyArea.svelte';
  import OpponentStrip from '../table/OpponentStrip.svelte';
  import PausedPanel from '../table/PausedPanel.svelte';
  import PhaseBar from '../table/PhaseBar.svelte';
  import PlanPanels from '../table/PlanPanels.svelte';
  import PlanSheet from '../table/PlanSheet.svelte';
  import RevealPanel from '../table/RevealPanel.svelte';
  import ShowdownList, { firstShown } from '../table/ShowdownList.svelte';
  import { showdownSteps } from '../table/showdown.js';
  import { shownBadge, shownMarkers } from '../table/shown-markers.js';
  import TargetGrid from '../table/TargetGrid.svelte';
  import { providePrimary } from '../table/primary.svelte.js';
  import { provideTableSettings } from '../table/table-settings.js';
  import type { Coach } from '../tutorial/coach.js';
  import { buzz } from '../haptics.js';
  import { display } from '../settings/display.svelte.js';
  import { focusScreenHeading } from '../shell.js';
  import { targetId } from '../cards.js';
  import { instructionText, problemText, rejectionText } from '../text.js';

  interface Props {
    localiser: Localiser;
    state: GameClientState;
    onCommand: (cmd: Command) => void;
    /** A Fluent id for a problem found on this side, such as a command that could not be sent. */
    notice?: string | null;
    /** Whether the connection notices use the local wording; online ones come from `banner`. */
    mode?: 'local' | 'online';
    /** Notices right under the bar, outside the scrolling middle, such as the connection banner. */
    banner?: Snippet;
    /** Shown at the top of the body, such as a saved game to resume. */
    children?: Snippet;
    /** Extra game menu items, such as continuing on another device. */
    menu?: Snippet;
    /** Resigns this seat; the menu offers Resign only while this is given. */
    onResign?: () => void;
    /** Asks for a pause once the round ends; the menu leaves the item out while this is undefined. */
    onPause?: () => void;
    /** Answers the pause; the pause panel is left out while this is undefined. */
    pauseActions?: { accept: () => void; cancel: () => void; resume: () => void };
    /** Shown in the pause panel while paused, such as an invite. */
    paused?: Snippet;
    /** Asks for a rematch after game over; Rematch is left out while this is undefined. */
    onRematch?: () => void;
    /** Opens the finished game's replay; View replay is left out while this is undefined. */
    onViewReplay?: () => void;
    /**
     * The coach that explains this table step by step: it holds the phase bar, rings what its step
     * is about and offers only its step's choice, and the table plays by fixed settings meanwhile.
     */
    coach?: Coach | null;
  }

  let {
    localiser: l,
    state: client,
    onCommand,
    notice = null,
    mode = 'local',
    banner,
    children,
    menu,
    onResign,
    onPause,
    pauseActions,
    paused,
    onRematch,
    onViewReplay,
    coach = null,
  }: Props = $props();
  let root: HTMLElement | undefined;
  const primary = providePrimary();
  const settings = provideTableSettings(() => coach !== null);
  // Why a choice the coach doesn't offer is disabled.
  const coachReason = $derived(coach === null ? '' : plainText(coach.text));
  let menuOpen = $state(false);
  let logOpen = $state(false);

  const other = (seat: Seat): Seat => (seat === 'p0' ? 'p1' : 'p0');
  const index = (seat: Seat): 0 | 1 => (seat === 'p0' ? 0 : 1);

  const view = $derived(client.view);
  const seat = $derived(client.seat);
  const opponentSeat = $derived(seat === null ? null : other(seat));
  const names = $derived.by((): Record<Seat, string> => {
    const opponentName = (s: Seat): string => client.opponent.name ?? l.t(`seat-${s}`);
    return {
      p0: seat === 'p0' ? l.t('table-you') : opponentName('p0'),
      p1: seat === 'p1' ? l.t('table-you') : opponentName('p1'),
    };
  });
  const gameOverEvent = $derived(client.events.find(([, event]) => 'game_over' in event.kind)?.[1]);
  const problem = $derived(
    notice ??
      (client.status === 'rejected' || client.status === 'game_over' ? null : client.lastError),
  );

  const phase = $derived(view?.phase ?? null);
  const finished = $derived(typeof phase === 'object' && phase !== null && 'game_over' in phase);
  const inShowdown = $derived(
    phase === 'round_over' ||
      finished ||
      (typeof phase === 'object' && phase !== null && 'hunter_choice' in phase),
  );
  const canPlan = $derived(
    client.legal.some((cmd) => typeof cmd === 'object' && 'submit_plan' in cmd),
  );
  const revealing = $derived(
    typeof phase === 'object' &&
      phase !== null &&
      ('reveal_hourglass' in phase || 'reveal_potion' in phase),
  );
  // The Hunter prompt lives in the showdown list, which must show while it is offered.
  const showdown = $derived(
    (view !== null && view.showdown !== null) ||
      client.legal.some((cmd) => typeof cmd === 'object' && 'hunter_spend_cross' in cmd),
  );
  const hand = $derived(seat === null ? [] : (view?.players[index(seat)].hand ?? []));
  // My own sealed plan is revealed to me.
  const myPlan = $derived.by(() => {
    const plan = seat === null ? 'none' : (view?.players[index(seat)].plan ?? 'none');
    return typeof plan === 'object' && 'revealed' in plan ? plan.revealed : null;
  });
  // The opponent waits for this seat when only this seat is asked to act, outside the plan.
  const waitingForMe = $derived(
    phase !== 'plan' &&
      seat !== null &&
      opponentSeat !== null &&
      (client.pending?.seats.includes(seat) ?? false) &&
      !(client.pending?.seats.includes(opponentSeat) ?? false),
  );
  // A pause can be asked for only while nothing about one is open yet.
  const pausable = $derived(
    client.status === 'playing' && client.pause.requestedBy === null && !client.pause.paused,
  );

  // The game and round whose showdown has shown all its results; a game ending in one shows them first.
  let shownAllFor = $state<string | null>(null);
  /** Whether the showdown's earlier results are collapsed for want of room. */
  let showdownTight = $state(false);
  const roundKey = $derived(`${client.game}|${view?.round ?? 0}`);
  // The steps the showdown list has shown this round, as it last reported them.
  let stepsShown = $state<{ round: string; shown: number } | null>(null);
  // During a showdown, even while paused, the markers are as of the list's last shown step.
  const steps = $derived(
    view !== null && seat !== null && showdown ? showdownSteps(client.events) : [],
  );
  const reportedShown = $derived(stepsShown?.round === roundKey ? stepsShown.shown : undefined);
  const shownSteps = $derived(
    reportedShown ?? firstShown(steps.length, false, settings.showdownSpeed),
  );
  const markers = $derived(view === null ? null : shownMarkers(view.players, steps, shownSteps));
  // The Badge moves with the marker counts, on the step that ends the round.
  const badge = $derived(view === null ? null : shownBadge(view.badge, steps, shownSteps));
  const resignation = $derived(
    gameOverEvent !== undefined &&
      'game_over' in gameOverEvent.kind &&
      gameOverEvent.kind.game_over.reason === 'resignation',
  );
  // The game this mount saw unfinished; a game already over when it is opened skips its showdown.
  let liveFor = $state<number | null>(null);
  $effect.pre(() => {
    if (view !== null && !finished) liveFor = client.game;
  });
  const over = $derived(
    client.status === 'game_over' &&
      (liveFor !== client.game || !showdown || shownAllFor === roundKey || resignation),
  );
  // The first showdown result not shown yet; it and everything after it is read out once shown.
  const heldFrom = $derived(over ? null : (steps[shownSteps]?.[0]?.[0] ?? null));

  const title = $derived(
    coach !== null
      ? l.t('tutorial-heading')
      : over
        ? l.t('game-over-heading')
        : view === null
          ? l.t('table-heading')
          : l.t(inShowdown ? 'table-round-showdown' : 'table-round', { round: view.round }),
  );

  // Says whose move it is, so a table in another tab or window can be told apart.
  const pageTitle = $derived(
    coach !== null || over || view === null
      ? undefined
      : l.t(client.legal.length > 0 ? 'table-title-your-move' : 'table-title-waiting', {
          round: view.round,
        }),
  );

  // Changes only when what this seat is asked to do changes, not on every message.
  const phaseKey = $derived(
    `${client.game}|${client.status}|${over}|${view?.round ?? 0}|${client.pending?.kind ?? 'none'}|${client.legal.length > 0}|${client.pause.paused}`,
  );

  // A table that opens on a game's first plan is the screen the game starts on.
  const starting = untrack(
    () =>
      coach === null &&
      client.status === 'playing' &&
      !client.pause.paused &&
      phase === 'plan' &&
      view?.round === 1,
  );
  const openingKey = untrack(() => phaseKey);

  /** Moves focus to the first thing to do now, or to the instruction that explains why there is nothing. */
  function focusPhase(): void {
    if (root === undefined) return;
    const active = document.activeElement;
    const typing =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement ||
      (active instanceof HTMLElement && active.isContentEditable);
    if (typing && active.isConnected) return;
    // An open sheet or dialog keeps focus; a sheet that closes hands it on to what changed meanwhile.
    if (active instanceof HTMLElement && active.closest('dialog[open]') !== null) {
      focusMissed = true;
      return;
    }
    focusMissed = false;
    // Until the first phase moves on, the screen's heading has focus, as on any new screen.
    if (starting && phaseKey === openingKey) {
      focusScreenHeading();
      return;
    }
    const instruction = root.querySelector<HTMLElement>('[data-testid="phase-instruction"]');
    // The coach's text is what changes with each of its steps.
    if (coach !== null) {
      if (coach.step !== coachFocused) {
        coachFocused = coach.step;
        if (hadFocus) instruction?.focus();
        return;
      }
      // The step's text has been read already; its Next takes focus once offered.
      const lost = active === null || active === document.body || !active.isConnected;
      (
        root.querySelector<HTMLElement>('[data-testid="coach-next"]') ?? (lost ? instruction : null)
      )?.focus();
      return;
    }
    const target =
      root.querySelector<HTMLElement>('[data-focus="game-over"]') ??
      root.querySelector<HTMLElement>('[data-focus="paused"]') ??
      // A plan starts in the hand, with the first character that can be chosen.
      (canPlan
        ? root.querySelector<HTMLElement>(
            '[data-testid="plan-characters"] .hit:not([aria-disabled="true"])',
          )
        : null) ??
      root.querySelector<HTMLElement>('[data-phase-focus]:not([aria-disabled="true"])') ??
      root.querySelector<HTMLElement>('[data-testid="phase-actions"] li button:enabled') ??
      // Until focus has been on the table, the screen's heading keeps it, not the instruction.
      (hadFocus ? instruction : null);
    if (target) focusByApp(target);
  }

  let focusMissed = false;
  let hadFocus = false;
  // The coach step whose text focus last moved to.
  let coachFocused: number | null = null;
  // The panels hand their primary actions to the phase bar after they mount.
  const hostedKey = $derived(primary.shown.map((hosted) => hosted.id).join(','));

  // A coach moves focus only when its step changes.
  const focusKey = $derived(coach === null ? `${phaseKey}#${hostedKey}` : `coach|${coach.step}`);
  $effect(() => {
    void focusKey;
    untrack(focusPhase);
  });

  // The coach's button waits while the showdown still has results to step through.
  const coachButton = $derived(
    coach !== null && coach.button !== null && !(showdown && shownAllFor !== roundKey),
  );

  // Rings what the coach's step is about, following the parts as they are drawn and redrawn.
  $effect(() => {
    const ids = coach?.ring ?? [];
    const frame = root;
    if (frame === undefined) return;
    const selector = ids.map((id) => `[data-testid="${id}"]`).join(',');
    const mark = (): void => {
      frame.querySelectorAll<HTMLElement>('.coach-ring').forEach((ringed) => {
        if (!ids.includes(ringed.dataset['testid'] ?? '')) ringed.classList.remove('coach-ring');
      });
      if (selector === '') return;
      frame.querySelectorAll(selector).forEach((part) => {
        // Adding a class it already has would report a change and call this again.
        if (!part.classList.contains('coach-ring')) part.classList.add('coach-ring');
      });
    };
    mark();
    if (ids.length === 0) return;
    const watch = new MutationObserver(mark);
    watch.observe(frame, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'data-testid'],
    });
    return () => {
      watch.disconnect();
      frame
        .querySelectorAll('.coach-ring')
        .forEach((ringed) => ringed.classList.remove('coach-ring'));
    };
  });

  /** Opens a sheet; only a change that arrives while it is open moves focus once it closes. */
  function openSheet(open: () => void): void {
    focusMissed = false;
    open();
  }

  /** Closes a sheet, then moves focus to the action that arrived while it was open. */
  async function closeSheet(close: () => void): Promise<void> {
    close();
    if (!focusMissed) return;
    await tick();
    focusPhase();
  }

  // Names the offer this seat holds, so a reconnect that brings back the same offer stays silent.
  const offer = $derived(
    client.legal.length > 0 ? `${view?.round ?? 0}|${client.pending?.kind ?? 'none'}` : null,
  );
  // A rematch replaces the whole table, so its start is read out here.
  const openedGame = untrack(() => client.game);
  const rematchAnnouncement = $derived(
    client.game === openedGame ? '' : l.t('rematch-started', { number: client.game + 1 }),
  );
  // The game as it started, announced once in the language then shown.
  let startedAs = $state.raw<GameClientState | null>(null);
  let startedIn: Localiser | null = null;
  onMount(() => {
    if (!starting) return;
    const opened = client;
    const timer = setTimeout(() => {
      startedAs = opened;
      startedIn = l;
    }, FIRST_ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  });
  // A change of language clears the start rather than reword it, which would read it again.
  $effect.pre(() => {
    const shown = l;
    if (startedIn !== null && shown !== startedIn) {
      startedIn = null;
      startedAs = null;
    }
  });
  const startAnnouncement = $derived(
    startedAs === null || startedAs.seat === null || startedAs.view === null
      ? ''
      : l.t('table-game-started', {
          seat: l.t(`seat-${startedAs.seat}`),
          round: startedAs.view.round,
          instruction: instructionText(l, startedAs),
        }),
  );

  let buzzedFor: string | null = null;
  $effect(() => {
    const now = offer;
    if (now === null || now === buzzedFor) return;
    buzzedFor = now;
    if (display.haptics) buzz();
  });
</script>

{#snippet menuButton()}
  <IconButton
    icon="menu"
    label={l.t('menu-summary')}
    aria-haspopup="dialog"
    data-testid="game-menu-toggle"
    onclick={() => openSheet(() => (menuOpen = true))}
  />
{/snippet}

{#snippet logButton()}
  <IconButton
    icon="log"
    label={l.t('drawer-summary')}
    aria-haspopup="dialog"
    data-testid="log-toggle"
    onclick={() => openSheet(() => (logOpen = true))}
  />
{/snippet}

{#snippet unofficialNotice()}
  <UnofficialNotice localiser={l} placement="inline" />
{/snippet}

{#snippet phaseBar()}
  {#if view !== null && seat !== null}
    {#key client.game}
      <PhaseBar
        localiser={l}
        state={client}
        {view}
        {onCommand}
        hosted={primary.shown}
        hostedInstruction={primary.instruction}
        {coach}
        {coachButton}
        quiet={showdown && !client.pause.paused && shownAllFor !== roundKey}
      />
    {/key}
  {/if}
{/snippet}

<div class="frame" bind:this={root} onfocusin={() => (hadFocus = true)}>
  <Screen
    {title}
    {pageTitle}
    testId="table"
    fit
    tight
    back={over ? l.t('back') : undefined}
    left={menuButton}
    right={logButton}
    {banner}
    footer={over ? undefined : phaseBar}
    note={over ? unofficialNotice : undefined}
  >
    {#if mode === 'local'}
      {#if client.status === 'disconnected'}
        <p class="alert" role="alert" data-testid="disconnected">
          {l.t('status-disconnected-detail')}
        </p>
      {:else if client.status === 'rejected'}
        <p class="alert" role="alert" data-testid="rejected">
          {rejectionText(l, client.lastError)}
        </p>
      {/if}
    {/if}
    {@render children?.()}
    <p
      role="status"
      class={['alert', { 'visually-hidden': problem === null }]}
      data-testid="problem"
    >
      {problem === null
        ? ''
        : l.t('problem-last', { detail: problemText(l, problem, mode === 'online') })}
    </p>
    <p role="status" class="visually-hidden" data-testid="game-announcement">
      {rematchAnnouncement === '' ? startAnnouncement : rematchAnnouncement}
    </p>
    {#if view !== null && seat !== null}
      {#if menuOpen}
        <GameMenu
          localiser={l}
          {view}
          {seat}
          canResign={client.status === 'playing' && !client.pause.paused && onResign !== undefined}
          onResign={() => {
            menuOpen = false;
            onResign?.();
          }}
          onPause={pausable && onPause !== undefined
            ? () => {
                menuOpen = false;
                onPause();
              }
            : undefined}
          onclose={() => void closeSheet(() => (menuOpen = false))}
          children={menu}
        />
      {/if}
      {#key client.game}
        <LogDrawer
          localiser={l}
          events={client.events}
          {seat}
          tiebreak={client.config?.tiebreak ?? null}
          open={logOpen}
          onclose={() => void closeSheet(() => (logOpen = false))}
          {heldFrom}
        />
      {/key}
    {/if}

    {#if over && view !== null && seat !== null && opponentSeat !== null}
      <GameOver
        localiser={l}
        {seat}
        gameOver={gameOverEvent}
        round={view.round}
        player={view.players[index(seat)]}
        opponentName={client.opponent.name ?? l.t('player-opponent-cap')}
        rematchReady={client.rematchReady}
        {onRematch}
        {onViewReplay}
      />
    {:else}
      {#if view !== null && seat !== null && opponentSeat !== null}
        <OpponentStrip
          localiser={l}
          name={names[opponentSeat]}
          connected={client.opponent.connected}
          player={view.players[index(opponentSeat)]}
          hasBadge={badge === opponentSeat}
          markers={markers?.[index(opponentSeat)]}
          animate
          {waitingForMe}
        />
      {/if}

      <div class="middle" data-testid="phase-panels">
        {#if pauseActions !== undefined && seat !== null}
          <PausedPanel
            localiser={l}
            pause={client.pause}
            {seat}
            onAccept={pauseActions.accept}
            onCancel={pauseActions.cancel}
            onResume={pauseActions.resume}
            children={paused}
          />
        {/if}

        <!-- While paused, the pause panel stands alone, so only Resume is offered. -->
        {#if view !== null && seat !== null && !client.pause.paused}
          {#key client.game}
            {#if canPlan}
              <PlanSheet
                localiser={l}
                {hand}
                legal={client.legal}
                config={client.config}
                {onCommand}
                errorCount={client.errorCount}
                allow={coach?.allow ?? null}
                allowReason={coachReason}
              />
            {:else if phase === 'plan'}
              <TargetGrid
                localiser={l}
                {hand}
                compact={coach !== null}
                shown={(card) => ({
                  state: myPlan?.targets.some((t) => targetId(t) === targetId(card))
                    ? 'selected'
                    : 'normal',
                })}
              />
              <HandFan localiser={l} {hand} chosen={myPlan?.character ?? null} testId="my-hand" />
            {/if}
            {#if revealing}
              <RevealPanel
                localiser={l}
                {view}
                {seat}
                events={client.events}
                legal={client.legal}
                {onCommand}
                tiebreak={client.config?.tiebreak ?? null}
                errorCount={client.errorCount}
                allow={coach?.allow ?? null}
              />
            {/if}
            {#if showdown}
              <PlanPanels
                localiser={l}
                {view}
                events={client.events}
                {seat}
                compact={showdownTight}
              />
              {#key view.round}
                <ShowdownList
                  localiser={l}
                  events={client.events}
                  {seat}
                  legal={client.legal}
                  {onCommand}
                  errorCount={client.errorCount}
                  onCaughtUp={focusPhase}
                  onShown={(all) => (shownAllFor = all ? roundKey : null)}
                  onStepsShown={(shown) => (stepsShown = { round: roundKey, shown })}
                  startAt={reportedShown}
                  onTight={(tight) => (showdownTight = tight)}
                  opponentHealth={opponentSeat === null
                    ? null
                    : view.players[index(opponentSeat)].health}
                />
              {/key}
            {/if}
          {/key}
        {/if}
      </div>

      {#if view !== null && seat !== null}
        <MyArea
          localiser={l}
          name={l.t(`seat-${seat}`)}
          {view}
          {seat}
          markers={markers?.[index(seat)]}
          hasBadge={badge === seat}
          animate
        />
      {/if}
    {/if}
  </Screen>
</div>

<style>
  .frame {
    display: contents;
  }

  .middle {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
  }

  /* A dashed ring, a shape as well as a colour, that never moves. */
  /* It wins over a card's own chosen and focus outlines, so the ring stays while the card is used. */
  :global([data-testid].coach-ring) {
    outline: 3px dashed var(--focus) !important;
    outline-offset: 3px !important;
  }

  /* Keyboard focus on a ringed part shows as a solid band outside the ring. */
  :global([data-testid].coach-ring:focus-visible) {
    box-shadow:
      0 0 0 calc(3px + var(--focus-width)) var(--bg),
      0 0 0 calc(5px + var(--focus-width)) var(--focus);
  }

  /* Forced colours drop the band, so the ring turns solid in the highlight colour instead. */
  @media (forced-colors: active) {
    :global([data-testid].coach-ring:focus-visible) {
      outline: 3px solid Highlight !important;
    }
  }

  .alert {
    background: var(--surface);
    border: 1px solid var(--line);
    border-inline-start: 3px solid var(--warn);
    border-radius: 8px;
    flex: none;
    font-size: 0.8125rem;
    margin: 0;
    padding: 6px 9px;
  }
</style>
