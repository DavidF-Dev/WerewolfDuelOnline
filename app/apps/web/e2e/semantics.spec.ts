import { expect, test, type Locator, type Page } from '@playwright/test';
import { openGalleryEntry } from './gallery-entries.js';

/** The ids that describe `element`, as the elements they name. */
const describers = (page: Page, element: Locator): Promise<string[]> =>
  element.evaluate((node) =>
    (node.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter((id) => id !== '')
      .map((id) => document.getElementById(id)?.textContent ?? ''),
  );

test.describe('the reveal and showdown sides', () => {
  test("a side's who, initiative and targets are in the accessibility tree", async ({ page }) => {
    await openGalleryEntry(page, 'table-reveal-hourglasses');
    const sides = page.getByTestId('reveal-sides');
    await expect(sides.getByRole('group', { name: "Opponent's side" })).toMatchAriaSnapshot(`
      - group "Opponent's side":
        - img "Character face down"
        - text: Opponent Initiative unknown
        - img /^Still choosing Hourglasses|Placed \\d+ Hourglass/
    `);
    await expect(sides.getByRole('group', { name: 'Your side' })).toMatchAriaSnapshot(`
      - group "Your side":
        - img /^\\d, [A-Za-z ]+, (Human|Werewolf)\\. /
        - text: /You Initiative \\d/
        - list "Targets":
          - listitem: /^[A-Za-z ]+$/
    `);

    await openGalleryEntry(page, 'table-showdown');
    const panels = page.getByTestId('plan-panels');
    for (const name of ['Your side', "Opponent's side"]) {
      const side = panels.getByRole('group', { name });
      await expect(side).toMatchAriaSnapshot(`
        - group "${name}":
          - img /^\\d, [A-Za-z ]+, (Human|Werewolf)\\. /
          - text: /^(You|Opponent) Initiative \\d/
          - list "Targets":
            - listitem: /^[A-Za-z ]+$/
      `);
    }
  });

  test('a side with more targets than chips still reads every target, and not "+n"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const id of ['table-reveal-potion-wolf-king-five', 'table-showdown-wolf-king-five']) {
      await openGalleryEntry(page, id);
      const list = page.getByRole('list', { name: 'Targets' }).filter({
        has: page.locator('[data-part="side-more"]:not([hidden])'),
      });
      await expect(list, `${id}: the chips overflow`).toHaveCount(1);
      const heard = await list.ariaSnapshot();
      expect(heard, `${id}: no "+n" is read`).not.toMatch(/\+\d/);
      await expect(list.getByRole('listitem'), `${id}: five targets heard`).toHaveCount(5);
    }
  });

  test("the card is described by its side's text", async ({ page }) => {
    await openGalleryEntry(page, 'table-showdown');
    const panels = page.getByTestId('plan-panels');
    const mine = panels.getByRole('group', { name: 'Your side' }).getByRole('img').first();
    await expect(mine).toHaveAccessibleDescription(
      /^You: [A-Za-z ]+ targeting .+\. Initiative \d+( \(printed \d+\))?\. Acts (first|second)\.$/,
    );
    const theirs = panels.getByRole('group', { name: "Opponent's side" }).getByRole('img').first();
    await expect(theirs).toHaveAccessibleDescription(/^Opponent: .+\. Acts (first|second)\.$/);
  });
});

test.describe('cards that do nothing', () => {
  test('targets before a character is chosen are aria-disabled with the reason', async ({
    page,
  }) => {
    await openGalleryEntry(page, 'table-plan-none-chosen');
    const targets = page.getByTestId('plan-targets').getByRole('button');
    await expect(targets).toHaveCount(await page.locator('[data-testid^="target-slot-"]').count());
    for (const target of await targets.all()) {
      await expect(target).toHaveAttribute('aria-disabled', 'true');
      await expect(target).toHaveAccessibleDescription('Choose a character first.');
      // They still look as they did: neither faded nor crossed out.
      await expect(target.locator('xpath=..')).not.toHaveClass(/\b(faded|crossed|disabled)\b/);
    }
    const first = targets.first();
    await first.click({ force: true });
    await expect(first).not.toHaveAttribute('aria-pressed', /.*/);
    await expect(page.locator('[data-part="reason"]')).toHaveText('Choose a character first.');
  });

  test('preview-only cards are focusable images that open the preview', async ({ page }) => {
    await openGalleryEntry(page, 'table-round-summary');
    const card = page.getByTestId('round-set-aside-card');
    await expect(card).toHaveRole('img');
    await expect(card).toHaveAttribute('tabindex', '0');
    // Tab reaches it, as a stop of its own.
    let reached = false;
    for (let press = 0; press < 40 && !reached; press++) {
      await page.keyboard.press('Tab');
      reached = await card.evaluate((element) => element === document.activeElement);
    }
    expect(reached, 'Tab reaches the card').toBe(true);
    await expect(card).toBeFocused();
    await expect(page.locator('[data-part="popover"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-part="popover"]')).toHaveCount(0);
  });

  test('replay cards are focusable images', async ({ page }) => {
    await openGalleryEntry(page, 'replay');
    const hands = page.locator('[data-testid^="replay-hand-"]');
    await expect(hands.getByRole('button')).toHaveCount(0);
    const cards = hands.getByRole('img', { name: /^\d, / });
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all()) await expect(card).toHaveAttribute('tabindex', '0');
  });
});

test('the log sheet opens with focus on its heading', async ({ page }) => {
  await openGalleryEntry(page, 'table-plan');
  await page.getByTestId('log-toggle').click();
  const sheet = page.getByTestId('log-drawer');
  await expect(sheet.getByRole('heading', { level: 2, name: 'Game log and rules' })).toBeFocused();
});

test.describe('minor findings', () => {
  test('no empty update landmark', async ({ page }) => {
    await openGalleryEntry(page, 'home');
    await expect(page.getByRole('region', { name: 'App updates' })).toHaveCount(0);
    await openGalleryEntry(page, 'update-banner');
    await expect(page.getByRole('region', { name: 'App updates' })).toHaveCount(1);
  });

  test("the phase bar's step is inside the Actions region", async ({ page }) => {
    await openGalleryEntry(page, 'table-plan');
    await expect(
      page.getByRole('region', { name: 'Actions' }).getByTestId('phase-step'),
    ).toHaveText('Plan');
  });

  test('my area has a heading, as the opponent strip does', async ({ page }) => {
    await openGalleryEntry(page, 'table-plan');
    const mine = page.getByTestId('my-area');
    await expect(mine.getByRole('heading', { level: 2, name: /^You: / })).toHaveCount(1);
    await expect(page.getByTestId('opponent').getByRole('heading', { level: 2 })).toHaveCount(1);
  });

  test('Seal plan stays focusable while not ready', async ({ page }) => {
    await openGalleryEntry(page, 'table-plan-none-chosen');
    const seal = page.getByTestId('seal-plan');
    await expect(seal).toHaveAttribute('aria-disabled', 'true');
    await expect(seal).not.toHaveAttribute('disabled', /.*/);
    await expect(seal).toHaveAccessibleDescription('This is not a complete plan yet.');
    await seal.focus();
    await expect(seal).toBeFocused();
  });

  test('the PIN error is linked to its field', async ({ page }) => {
    await openGalleryEntry(page, 'rejoin-pin');
    await page.getByTestId('rejoin-pin').fill('12');
    await page.getByTestId('rejoin-submit').click();
    const pin = page.getByTestId('rejoin-pin');
    await expect(pin).toHaveAttribute('aria-invalid', 'true');
    expect(await describers(page, pin)).toContain(
      'Enter the four-digit PIN, or choose "I don\'t know my PIN".',
    );
  });

  test('the QR code is named for what it holds, not spelt out', async ({ page }) => {
    await openGalleryEntry(page, 'invite-waiting');
    await expect(page.getByTestId('invite-qr')).toHaveAccessibleName('QR code of the invite link');
  });

  test('the Dismiss button says what it dismisses', async ({ page }) => {
    await openGalleryEntry(page, 'home-newcomer');
    await expect(page.getByTestId('home-newcomer-dismiss')).toHaveAccessibleName(
      'Dismiss the tutorial suggestion',
    );
  });

  test('the table description says who holds the Badge in a sentence of its own', async ({
    page,
  }) => {
    await openGalleryEntry(page, 'table-menu');
    await page.getByRole('button', { name: 'Describe table' }).click();
    const text = (await page.getByTestId('table-description').innerText()).split('\n');
    expect(text.join(' ')).not.toMatch(/ and Holds the /);
    expect(
      text.filter((line) => /^(You hold|Your opponent holds) the Badge\.$/.test(line)),
    ).toHaveLength(1);
  });

  test('the game name is marked as English in Japanese', async ({ page }) => {
    await openGalleryEntry(page, 'home', 'lang=ja');
    await expect(page.getByTestId('footer').locator('[lang="en"]').first()).toHaveText(
      'Werewolf: Duel!',
    );
  });
});
