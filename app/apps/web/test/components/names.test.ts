import { render, screen } from '@testing-library/svelte';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLocaliser, loadLocale } from '@wwd/client-core';
import NewcomerCard from '../../src/components/NewcomerCard.svelte';
import UnofficialNotice from '../../src/components/UnofficialNotice.svelte';
import { nameRuns } from '../../src/text.js';

beforeAll(() => Promise.all([loadLocale('de'), loadLocale('ja')]));

describe('names in English', () => {
  it('the game name is marked as English in German and Japanese', () => {
    for (const lang of ['de', 'ja'] as const) {
      const l = createLocaliser(lang);
      const notice = render(UnofficialNotice, { props: { localiser: l, placement: 'inline' } });
      const marked = notice.container.querySelector('[lang="en"]');
      expect(marked?.textContent, lang).toBe('Werewolf: Duel!');
      expect(screen.getByTestId('unofficial-notice').textContent?.trim()).toBe(
        l.t('footer-unofficial'),
      );
      notice.unmount();
      const card = render(NewcomerCard, { props: { localiser: l, onDismiss: () => {} } });
      expect(card.container.querySelector('h2 [lang="en"]')?.textContent, lang).toBe(
        'Werewolf: Duel!',
      );
      card.unmount();
    }
  });

  it('marks the publisher too, and nothing in English text', () => {
    const de = createLocaliser('de');
    expect(nameRuns(de, de.t('footer-not-affiliated'))).toEqual([
      { text: 'Steht in keiner Verbindung zu ', english: false },
      { text: 'Whales Entertainment', english: true },
      { text: '.', english: false },
    ]);
    const en = createLocaliser('en');
    const text = en.t('footer-unofficial');
    expect(nameRuns(en, text)).toEqual([{ text, english: false }]);
  });
});
