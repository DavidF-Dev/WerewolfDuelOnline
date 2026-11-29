import { render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocaliser } from '@wwd/client-core';
import App from '../src/App.svelte';

const localiser = createLocaliser('en');

async function goTo(hash: string): Promise<void> {
  if (location.hash === hash) return;
  const changed = new Promise((resolve) =>
    window.addEventListener('hashchange', resolve, { once: true }),
  );
  location.hash = hash;
  await changed;
}

afterEach(async () => {
  await goTo('#/');
});

describe('App', () => {
  it('shows the unofficial notice on every route', async () => {
    render(App);
    const notice = localiser.t('footer-unofficial');
    expect(screen.getByTestId('home')).toBeTruthy();
    expect(screen.getByTestId('unofficial-notice').textContent).toBe(notice);

    await goTo('#/join');
    expect(screen.queryByTestId('home')).toBeNull();
    expect(screen.getByTestId('unofficial-notice').textContent).toBe(notice);
    expect(screen.getAllByText(notice)).toHaveLength(1);
  });

  it('opens the address as it is when the app starts, not as it was first loaded', async () => {
    await goTo('#/rejoin');
    render(App);
    expect(screen.getByTestId('rejoin')).toBeTruthy();
  });

  it('opens the settings, about and how to play screens with one notice each', async () => {
    render(App);
    const notice = localiser.t('footer-unofficial');
    for (const [hash, testId] of [
      ['#/settings', 'settings'],
      ['#/about', 'about'],
      ['#/how-to-play', 'how-to-play'],
    ] as const) {
      await goTo(hash);
      expect(await screen.findByTestId(testId)).toBeTruthy();
      expect(screen.getAllByText(notice)).toHaveLength(1);
    }
  });

  it('opens the rules and the tutorial from code fetched apart, keeping the heading focused', async () => {
    render(App);
    for (const [hash, testId, heading] of [
      ['#/how-to-play', 'how-to-play', localiser.t('how-to-play-heading')],
      ['#/rules/goal', 'rules', localiser.t('rules-goal-title')],
      ['#/tutorial', 'tutorial', localiser.t('tutorial-heading')],
    ] as const) {
      await goTo(hash);
      const shown = await screen.findByTestId(new RegExp(`^${testId}(-loading)?$`));
      expect(shown, `${hash} draws its own screen or its stand-in`).toBeTruthy();
      await screen.findByTestId(testId);
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole('heading', { level: 1, name: heading }),
        ),
      );
      expect(screen.queryByTestId(`${testId}-loading`)).toBeNull();
    }
  });
});
