import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { defaultRulesConfig, type Character } from '@wwd/engine';
import { createLocaliser } from '@wwd/client-core';
import PlanSheet from '../../src/table/PlanSheet.svelte';
import TargetGrid from '../../src/table/TargetGrid.svelte';
import { gameDealing } from '../games.js';

const localiser = createLocaliser('en');

/** The plan builder for a seat dealt every card in `cards`. */
function planFor(cards: Character[]) {
  const game = gameDealing('p0', cards);
  const hand = game.view({ seat: 'p0' }).players[0].hand ?? [];
  const legal = game.legalActions('p0');
  render(PlanSheet, {
    props: { localiser, hand, legal, config: defaultRulesConfig(), onCommand: () => {} },
  });
  return hand;
}

const targets = (): HTMLElement[] =>
  within(screen.getByRole('region', { name: 'Targets' })).getAllByRole('button');

const frame = (button: HTMLElement): HTMLElement => button.closest('.frame') as HTMLElement;

describe('TargetGrid', () => {
  it('cards in the hand are not shown', () => {
    const hand: Character[] = ['knight', 'witch', 'villager'];
    render(TargetGrid, { props: { localiser, hand } });
    const grid = screen.getByRole('region', { name: 'Targets' });
    const shown = Array.from(grid.querySelectorAll<HTMLElement>('li[data-card]'), (li) =>
      li.getAttribute('data-card'),
    );
    expect(shown).toEqual(['hunter', 'wolf_king', 'wolfen', 'seer', 'wolf_beauty', 'fool']);
    expect(grid.querySelectorAll('.hit')).toHaveLength(6);
    expect(grid.querySelector('[data-part="in-hand"]')).toBeNull();
  });

  it('nothing is faded before a character is chosen', () => {
    const hand = planFor(['knight', 'seer', 'villager']);
    expect(targets()).toHaveLength(9 - hand.length);
    for (const target of targets()) {
      expect(frame(target).classList.contains('disabled')).toBe(false);
      expect(frame(target).classList.contains('faded')).toBe(false);
    }
  });

  it('targets before a character is chosen are aria-disabled with the reason', async () => {
    const hand = planFor(['knight', 'seer', 'villager']);
    for (const target of targets()) {
      const name = target.getAttribute('aria-label')!;
      expect(target.getAttribute('aria-disabled'), name).toBe('true');
      expect(target.getAttribute('aria-pressed'), name).toBeNull();
      const described = document.getElementById(target.getAttribute('aria-describedby') ?? '');
      expect(described?.textContent, name).toBe('Choose a character first.');
    }
    const first = targets()[0]!;
    const id = first.dataset['testid']!;
    await userEvent.click(first);
    expect(screen.getByTestId(id).getAttribute('aria-pressed'), 'not chosen').toBeNull();
    expect(hand).toContain('knight');
    await userEvent.click(screen.getByTestId('plan-character-knight'));
    const wolfen = screen.getByTestId('target-wolfen');
    expect(wolfen.getAttribute('aria-disabled')).toBeNull();
    expect(wolfen.getAttribute('aria-describedby')).toBeNull();
  });

  it('a grid that only shows the cards draws them as focusable images', () => {
    render(TargetGrid, { props: { localiser, hand: ['knight', 'witch', 'villager'] } });
    const grid = screen.getByRole('region', { name: 'Targets' });
    expect(within(grid).queryAllByRole('button')).toEqual([]);
    const images = within(grid).getAllByRole('img', {
      name: /, (Human|Werewolf)[.] |^The Fool[.]/,
    });
    expect(images).toHaveLength(6);
    // The grid is one Tab stop, its first card; the arrow keys reach the others.
    expect(images.map((image) => image.tabIndex)).toEqual([0, -1, -1, -1, -1, -1]);
  });

  it("targets the chosen character can't use are faded, not crossed", async () => {
    planFor(['knight', 'seer', 'villager']);
    await userEvent.click(screen.getByTestId('plan-character-knight'));
    const humans = targets().filter((t) => / Human[.]/.test(t.getAttribute('aria-label')!));
    expect(humans.length).toBeGreaterThan(0);
    for (const human of humans) {
      expect(human.getAttribute('aria-disabled')).toBe('true');
      expect(frame(human).classList.contains('faded')).toBe(true);
      expect(frame(human).classList.contains('crossed')).toBe(false);
    }
    const werewolves = targets().filter((t) => / Werewolf[.]/.test(t.getAttribute('aria-label')!));
    for (const werewolf of werewolves) {
      expect(werewolf.getAttribute('aria-disabled')).toBeNull();
      expect(frame(werewolf).classList.contains('faded')).toBe(false);
    }
  });
});
