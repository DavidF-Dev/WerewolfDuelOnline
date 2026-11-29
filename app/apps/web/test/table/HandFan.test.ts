import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createLocaliser } from '@wwd/client-core';
import HandFan from '../../src/table/HandFan.svelte';

const localiser = createLocaliser('en');

describe('HandFan', () => {
  it('a hand held back with a reason is inert buttons that say why, drawn as they are', async () => {
    render(HandFan, {
      props: {
        localiser,
        hand: ['knight', 'seer'],
        inertReason: 'Read the coach first.',
        testId: 'hand',
      },
    });
    for (const id of ['knight', 'seer']) {
      const card = screen.getByTestId(`plan-character-${id}`);
      expect(card.tagName).toBe('BUTTON');
      expect(card.getAttribute('aria-disabled'), id).toBe('true');
      expect(card.getAttribute('aria-pressed'), id).toBeNull();
      const reason = document.getElementById(card.getAttribute('aria-describedby') ?? '');
      expect(reason?.textContent, id).toBe('Read the coach first.');
      expect(card.closest('.frame')?.classList.contains('crossed'), id).toBe(false);
    }
    await userEvent.click(screen.getByTestId('plan-character-knight'));
    expect(document.querySelector('[data-part="reason"]')?.textContent).toBe(
      'Read the coach first.',
    );
  });

  it('a hand only on show is focusable images', () => {
    render(HandFan, { props: { localiser, hand: ['knight', 'seer'], testId: 'hand' } });
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getAllByRole('img', { name: /^\d, / })).toHaveLength(2);
  });
});
