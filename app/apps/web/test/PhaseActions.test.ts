import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createRawSnippet, type ComponentProps } from 'svelte';
import type { Command } from '@wwd/engine';
import { createLocaliser } from '@wwd/client-core';
import PhaseActions from '../src/components/PhaseActions.svelte';
import { FIRST_ANNOUNCEMENT_MS } from '../src/kit/announce.js';

function renderActions(legal: Command[]) {
  const onCommand = vi.fn<(cmd: Command) => void>();
  render(PhaseActions, {
    props: { localiser: createLocaliser('en'), legal, instruction: 'Do something.', onCommand },
  });
  const region = within(screen.getByRole('region', { name: 'Actions' }));
  const labels = region.queryAllByRole('button').map((b) => b.textContent?.trim());
  return { onCommand, region, labels };
}

describe('PhaseActions', () => {
  it('offers the next round', async () => {
    const { labels, region, onCommand } = renderActions(['next_round']);
    expect(labels).toEqual(['Next round']);
    await userEvent.click(region.getByRole('button', { name: 'Next round' }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith('next_round');
  });

  it('leaves the other commands to their own panels and shows the instruction', () => {
    const { labels, region } = renderActions([
      { submit_plan: { character: 'villager', targets: ['fool'] } },
      { place_hourglasses: { n: 0 } },
      { choose_potion_target: { card: 'witch' } },
      { hunter_spend_cross: { spend: true } },
    ]);
    expect(labels).toEqual([]);
    expect(region.getByText('Do something.')).toBeTruthy();
  });

  it('ignores repeated presses until the legal list changes', async () => {
    const legal: Command[] = ['next_round'];
    const onCommand = vi.fn<(cmd: Command) => void>();
    const { rerender } = render(PhaseActions, {
      props: { localiser: createLocaliser('en'), legal, instruction: 'Go.', onCommand },
    });
    const button = screen.getByRole('button', { name: 'Next round' });
    await userEvent.dblClick(button);
    await userEvent.click(button);
    expect(onCommand).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await rerender({ legal: ['next_round'] });
    await userEvent.click(screen.getByRole('button', { name: 'Next round' }));
    expect(onCommand).toHaveBeenCalledTimes(2);
  });
});

describe('PhaseActions announcements', () => {
  const localiser = createLocaliser('en');
  const settle = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, FIRST_ANNOUNCEMENT_MS + 50));

  /** Renders the actions and records every text their live copy of the instruction is given. */
  function renderLive(props: Partial<ComponentProps<typeof PhaseActions>> = {}) {
    const view = render(PhaseActions, {
      props: { localiser, legal: [], instruction: 'First.', onCommand: () => {}, ...props },
    });
    const live = screen.getByTestId('phase-announcement');
    const read: string[] = [];
    new MutationObserver(() => {
      if (live.textContent !== '') read.push(live.textContent ?? '');
    }).observe(live, { subtree: true, childList: true, characterData: true });
    return { view, live, read };
  }

  it('reads out a changed instruction once, but not the first one or an unchanged one', async () => {
    const { view, live, read } = renderLive();
    expect(live.getAttribute('role')).toBe('status');
    expect(screen.getByTestId('phase-instruction').hasAttribute('aria-live')).toBe(false);
    await settle();
    expect(read).toEqual([]);
    await view.rerender({ instruction: 'Second.' });
    await settle();
    expect(read).toEqual(['Second.']);
    // The same words drawn again, as when a panel hands the bar its own copy of them.
    const same = createRawSnippet(() => ({ render: () => '<span>Second.</span>' }));
    await view.rerender({ hostedInstruction: same });
    await settle();
    expect(read).toEqual(['Second.']);
  });

  it('a focused instruction is not also read out', async () => {
    const { view, read } = renderLive();
    await settle();
    await view.rerender({ instruction: 'Second.' });
    screen.getByTestId('phase-instruction').focus();
    await settle();
    expect(read).toEqual([]);
  });

  it('a change to an instruction that already has focus is read out', async () => {
    const { view, read } = renderLive();
    await settle();
    screen.getByTestId('phase-instruction').focus();
    await settle();
    await view.rerender({ instruction: 'Second.' });
    await settle();
    expect(read).toEqual(['Second.']);
  });

  it('clears the copy once focus reads the instruction, so it is not left to read twice', async () => {
    const { view, live } = renderLive();
    await settle();
    await view.rerender({ instruction: 'Second.' });
    await settle();
    expect(live.textContent).toBe('Second.');
    screen.getByTestId('phase-instruction').focus();
    await settle();
    expect(live.textContent).toBe('');
  });

  it('holds back a change while quiet and reads it once quiet ends', async () => {
    const { view, read } = renderLive();
    await settle();
    await view.rerender({ quiet: true, instruction: 'Second.' });
    await settle();
    expect(read).toEqual([]);
    await view.rerender({ quiet: false });
    await settle();
    expect(read).toEqual(['Second.']);
  });

  it('reads out the first instruction when asked to, leaving out hidden parts', async () => {
    const rich = createRawSnippet(() => ({
      render: () => '<span><span aria-hidden="true">Rich</span><span>Plain words.</span></span>',
    }));
    const { read } = renderLive({ announceFirst: true, hostedInstruction: rich });
    await settle();
    expect(read).toEqual(['Plain words.']);
  });
});
