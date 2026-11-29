import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createLocaliser } from '@wwd/client-core';
import MyArea from '../../src/table/MyArea.svelte';
import OpponentStrip from '../../src/table/OpponentStrip.svelte';
import { newGame } from '../games.js';

const localiser = createLocaliser('en');

describe('MyArea', () => {
  it('my area has a heading, as the opponent strip does', () => {
    const view = newGame(12).view({ seat: 'p1' });
    render(MyArea, { props: { localiser, name: 'Player 2', view, seat: 'p1' } });
    render(OpponentStrip, {
      props: { localiser, name: 'Mika', connected: true, player: view.players[0], hasBadge: true },
    });
    const mine = screen.getByRole('region', { name: 'You: Player 2' });
    expect(within(mine).getByRole('heading', { level: 2, name: 'You: Player 2' })).toBeTruthy();
    const theirs = screen.getByRole('region', { name: 'Opponent: Mika' });
    expect(within(theirs).getByRole('heading', { level: 2 })).toBeTruthy();
  });
});
