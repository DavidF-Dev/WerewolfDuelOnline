import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Seat } from '@wwd/engine';
import { createLocaliser, eventContext, loadLocale } from '@wwd/client-core';
import { FIRST_ANNOUNCEMENT_MS } from '../../src/kit/announce.js';
import { setDisplaySettings } from '../../src/settings/display.svelte.js';
import { DEFAULT_SETTINGS } from '../../src/settings/settings.js';
import Table from '../../src/screens/Table.svelte';
import { showdownSteps } from '../../src/table/showdown.js';
import { logLine } from '../../src/text.js';
import { newGame, playUntil, stateFor } from '../games.js';

const localiser = createLocaliser('en');
const SEAT: Seat = 'p1';

/** What the announcer has read out, one entry per line. */
const announced = (): string[] =>
  within(screen.getByRole('log', { name: 'Announcements' }))
    .queryAllByText(/./)
    .map((line) => line.textContent ?? '');

const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, FIRST_ANNOUNCEMENT_MS + 50));

describe('Table announcements', () => {
  it('opponent action is announced', async () => {
    const game = newGame(12);
    const { rerender } = render(Table, {
      props: { localiser, state: stateFor(game, SEAT), onCommand: () => {} },
    });
    const log = screen.getByRole('log', { name: 'Announcements' });
    expect(log.getAttribute('aria-live')).toBe('polite');
    expect(log.textContent?.trim(), 'the backlog is not read out').toBe('');

    const theirs = game.legalActions('p0')[0];
    if (theirs === undefined) throw new Error('no plan offered');
    const [sealed] = game.apply('p0', theirs);
    if (sealed === undefined) throw new Error('no event');
    await rerender({ state: stateFor(game, SEAT) });
    const line = localiser.renderEvent(sealed, SEAT);
    expect(line).toMatch(/^Your opponent seals/);
    expect(log.textContent).toContain(line);

    const mine = game.legalActions(SEAT)[0];
    if (mine === undefined) throw new Error('no plan offered');
    const [own] = game.apply(SEAT, mine);
    if (own === undefined) throw new Error('no event');
    await rerender({ state: stateFor(game, SEAT) });
    expect(log.textContent, 'my own action is not announced').not.toContain(
      localiser.renderEvent(own, SEAT),
    );
  });

  it('the game start moves focus to the heading and announces it once', async () => {
    render(Table, {
      props: { localiser, state: stateFor(newGame(12), SEAT), onCommand: () => {} },
    });
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Round 1' }));
    const status = screen.getByTestId('game-announcement');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent?.trim(), 'the status is in place before its text').toBe('');
    await waitFor(() =>
      expect(status.textContent?.trim()).toBe(
        'Game started. You are Player 2, round 1. Choose a character and its targets, then seal your plan.',
      ),
    );
    expect(
      screen.getByTestId('phase-announcement').textContent,
      'the instruction is not read out as well',
    ).toBe('');
  });

  it('a change of language reads neither the start nor the log again', async () => {
    await loadLocale('de');
    const game = newGame(12);
    const { rerender } = render(Table, {
      props: { localiser, state: stateFor(game, SEAT), onCommand: () => {} },
    });
    const status = screen.getByTestId('game-announcement');
    await waitFor(() => expect(status.textContent?.trim()).not.toBe(''));
    const theirs = game.legalActions('p0')[0];
    if (theirs === undefined) throw new Error('no plan offered');
    game.apply('p0', theirs);
    await rerender({ state: stateFor(game, SEAT) });
    expect(announced()).toHaveLength(1);
    await rerender({ localiser: createLocaliser('de') });
    expect(status.textContent?.trim(), 'the start is cleared, not reworded').toBe('');
    expect(
      screen.getByTestId('announcer').textContent?.trim(),
      'the log is emptied, not reworded',
    ).toBe('');
    // Switching back brings neither back.
    await rerender({ localiser });
    expect(status.textContent?.trim()).toBe('');
    expect(announced()).toEqual([]);
  });

  it('a table opened in a later phase announces no start and keeps focus on its action', async () => {
    const game = newGame(12);
    playUntil(game, () => game.pending().kind === 'place_hourglasses');
    const seat = game.pending().seats[0]!;
    render(Table, { props: { localiser, state: stateFor(game, seat), onCommand: () => {} } });
    expect(document.activeElement?.textContent).toBe('Place 0 Hourglasses');
    await settled();
    expect(screen.getByTestId('game-announcement').textContent?.trim()).toBe('');
  });

  it('showdown results are read out as the list shows them, each once', async () => {
    const game = newGame(12);
    playUntil(game, () => game.view({ seat: SEAT }).phase !== 'plan');
    const { rerender } = render(Table, {
      props: { localiser, state: stateFor(game, SEAT), onCommand: () => {} },
    });
    const before = stateFor(game, SEAT).events.length;
    playUntil(game, () => game.pending().kind === 'next_round');
    const state = stateFor(game, SEAT);
    await rerender({ state });

    const steps = showdownSteps(state.events);
    expect(steps.length, 'the showdown has several steps').toBeGreaterThan(2);
    // The lines up to each later step's first result, less this seat's own.
    const linesBefore = (end: number): string[] =>
      state.events
        .slice(before, end - 1)
        .filter(([, event]) => {
          const kind = event.kind;
          return !('hourglasses_placed' in kind && kind.hourglasses_placed.seat === SEAT);
        })
        .map(([seq, event]) => logLine(localiser, event, SEAT, eventContext(state.events, seq)));
    const ends = [...steps.slice(1).map((step) => step[0]![0]), state.events.length + 1];
    expect(announced()).toEqual(linesBefore(ends[0]!));
    for (const end of ends.slice(1)) {
      await userEvent.click(screen.getByTestId('showdown-next'));
      expect(announced()).toEqual(linesBefore(end));
    }
    expect(screen.queryByTestId('showdown-next')).toBeNull();
    expect(screen.getByTestId('round-summary')).toBeTruthy();
    expect(announced().filter((line) => /^Round 1 ends/.test(line))).toHaveLength(1);
  });

  for (const [name, settings] of [
    ['the instant speed', { ...DEFAULT_SETTINGS, showdownSpeed: 'instant' }],
    ['reduced motion', { ...DEFAULT_SETTINGS, showdownSpeed: 'auto', reducedMotion: 'on' }],
  ] as const) {
    it(`under ${name}, every showdown result is read out at once, in order`, async () => {
      setDisplaySettings(settings);
      try {
        const game = newGame(12);
        playUntil(game, () => game.view({ seat: SEAT }).phase !== 'plan');
        const { rerender } = render(Table, {
          props: { localiser, state: stateFor(game, SEAT), onCommand: () => {} },
        });
        const before = stateFor(game, SEAT).events.length;
        playUntil(game, () => game.pending().kind === 'next_round');
        const state = stateFor(game, SEAT);
        await rerender({ state });
        expect(announced()).toEqual(
          state.events
            .slice(before)
            .filter(([, event]) => {
              const kind = event.kind;
              return !('hourglasses_placed' in kind && kind.hourglasses_placed.seat === SEAT);
            })
            .map(([seq, event]) =>
              logLine(localiser, event, SEAT, eventContext(state.events, seq)),
            ),
        );
      } finally {
        setDisplaySettings(DEFAULT_SETTINGS);
      }
    });
  }

  it('keeps every line it has read out', async () => {
    const game = newGame(12);
    const { rerender } = render(Table, {
      props: { localiser, state: stateFor(game, SEAT), onCommand: () => {} },
    });
    const before = stateFor(game, SEAT).events.length;
    playUntil(game, () => game.view({ seat: SEAT }).round === 3);
    const state = stateFor(game, SEAT);
    await rerender({ state });
    expect(state.events.length - before, 'more lines than the announcer once kept').toBeGreaterThan(
      8,
    );
    expect(announced().length).toBeGreaterThan(8);
  });
});
