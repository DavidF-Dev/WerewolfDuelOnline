import { expect, test, type Locator, type Page } from '@playwright/test';
import { openGalleryEntry } from './gallery-entries.js';
import { mulberry32, openTable, perform, playToEnd, snapshot, tabTo, type Table } from './game.js';

const APP = 'Werewolf: Duel! Online';

/** Deals a fixed game: the page's random bytes, and so the local referee's seed, follow `seed`. */
function fixedDeal(seed: number) {
  return (page: Page) =>
    page.addInitScript((start) => {
      let a = start >>> 0;
      const next = (): number => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
      };
      crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
        if (array === null) return array;
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        for (let i = 0; i < bytes.length; i++) bytes[i] = next() & 0xff;
        return array;
      };
    }, seed);
}

/** The deal whose second round gives a seat the Knight near the start of its hand. */
const KNIGHT_SEED = 1;

/** Plays the first round with the mouse, so both pages enter round 2's plan phase. */
async function toRoundTwo(table: Table): Promise<void> {
  await playToEnd(table, {
    random: mulberry32(KNIGHT_SEED),
    until: (s) => s.round === 2,
  });
  for (const page of [table.host, table.guest]) {
    await expect.poll(async () => (await snapshot(page)).legal.length).toBeGreaterThan(0);
  }
}

/** The page's hand cards, as their test ids, in order. */
const handIds = (page: Page): Promise<string[]> =>
  page
    .getByTestId('plan-characters')
    .locator('.hit')
    .evaluateAll((hits) => hits.map((hit) => (hit as HTMLElement).dataset['testid'] ?? ''));

const firstOffered = (page: Page): Locator =>
  page.getByTestId('plan-characters').locator('.hit:not([aria-disabled="true"])').first();

const firstAllowedTarget = (page: Page): Locator =>
  page.getByTestId('plan-targets').locator('.hit:not([aria-disabled="true"])').first();

test.describe('the plan from the keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'the keyboard is the same in every project');

  test('a new plan phase focuses the first offered hand card', async ({ context }) => {
    const table = await openTable(context, fixedDeal(KNIGHT_SEED));
    await toRoundTwo(table);
    for (const page of [table.host, table.guest]) {
      await expect(firstOffered(page)).toBeFocused();
      // The app moved focus there, so no large card covers the table.
      await expect(page.locator('[data-part="popover"]')).toHaveCount(0);
      // Only the hand's focused card is its Tab stop.
      const stops = await page
        .getByTestId('plan-characters')
        .locator('.hit')
        .evaluateAll((hits) => hits.filter((hit) => (hit as HTMLElement).tabIndex === 0).length);
      expect(stops).toBe(1);
    }
  });

  test('a plan takes at most 8 key presses from a new phase to sealing', async ({ context }) => {
    const table = await openTable(context, fixedDeal(KNIGHT_SEED));
    await toRoundTwo(table);
    let found: Page | undefined;
    for (const candidate of [table.host, table.guest]) {
      if ((await handIds(candidate)).includes('plan-character-knight')) found = candidate;
    }
    if (found === undefined) throw new Error(`no Knight in round 2 with seed ${KNIGHT_SEED}`);
    const page = found;
    await expect(firstOffered(page)).toBeFocused();

    let presses = 0;
    const press = async (key: string): Promise<void> => {
      presses += 1;
      await page.keyboard.press(key);
    };
    const hand = await handIds(page);
    const start = hand.indexOf((await firstOffered(page).getAttribute('data-testid')) ?? '');
    for (let i = start; i < hand.indexOf('plan-character-knight'); i++) await press('ArrowRight');
    const knight = page.getByTestId('plan-character-knight');
    await expect(knight).toBeFocused();
    await press('Enter');
    await expect(knight).toHaveAttribute('aria-pressed', 'true');

    const target = firstAllowedTarget(page);
    await expect(target).toBeFocused();
    await press('Enter');
    await expect(target).toHaveAttribute('aria-pressed', 'true');

    // Seal plan follows the targets in Tab order.
    await press('Tab');
    await expect(page.getByTestId('seal-plan')).toBeFocused();
    await press('Enter');
    await expect(page.getByTestId('confirm-no')).toBeFocused();
    await press('Shift+Tab');
    await press('Enter');
    await expect.poll(async () => (await snapshot(page)).myPlan).toBe('revealed');
    expect(presses).toBeLessThanOrEqual(8);
  });

  test('choosing a character focuses the first allowed target', async ({ context }) => {
    const { guest } = await openTable(context);
    await expect.poll(async () => (await snapshot(guest)).legal.length).toBeGreaterThan(0);
    // The game opens on the heading; Tab moves on to the hand, whose stop is its first offered card.
    await expect(guest.getByRole('heading', { level: 1, name: 'Round 1' })).toBeFocused();
    const card = firstOffered(guest);
    await tabTo(guest, (await card.getAttribute('data-testid')) ?? '');
    await guest.keyboard.press('Enter');
    const target = firstAllowedTarget(guest);
    await expect(target).toBeFocused();
    expect(await target.evaluate((hit) => hit.matches(':focus-visible'))).toBe(true);
    await expect(guest.locator('[data-part="popover"]')).toHaveCount(0);
    // Shift+Tab goes back to the hand, at the chosen card.
    await guest.keyboard.press('Shift+Tab');
    await expect(card).toBeFocused();
  });
});

/** The boxes of the target grid's cards, in order. */
const targetBoxes = (page: Page) =>
  page
    .getByTestId('plan-targets')
    .locator('li')
    .evaluateAll((items) =>
      items.map((item) => {
        const box = item.getBoundingClientRect();
        return { centre: box.left + box.width / 2, top: box.top, bottom: box.bottom };
      }),
    );

type TargetBox = Awaited<ReturnType<typeof targetBoxes>>[number];

/** The index among `boxes` at `row` whose centre is nearest `centre` across, the earlier on a tie (within half a pixel). */
const nearestIn = (boxes: TargetBox[], row: number[], centre: number): number =>
  row.reduce((best, i) =>
    Math.abs(boxes[i]!.centre - centre) < Math.abs(boxes[best]!.centre - centre) - 0.5 ? i : best,
  );

test("arrow keys follow the grid's rows at 150 % text", async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard focus at a fixed size');
  await page.setViewportSize({ width: 320, height: 640 });
  const seen = new Set<number>();
  for (const scale of [1, 1.5]) {
    await page.goto('about:blank');
    await openGalleryEntry(page, 'table-plan');
    await page.evaluate(async (value) => {
      document.documentElement.style.setProperty('--text-scale', String(value));
      for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
    }, scale);
    const hits = page.getByTestId('plan-targets').locator('.hit');
    const boxes = await targetBoxes(page);
    const indices = boxes.map((_, i) => i);
    const first = indices.filter((i) => boxes[i]!.top < boxes[0]!.bottom - 1);
    const second = indices.filter(
      (i) =>
        boxes[i]!.top >= boxes[0]!.bottom - 1 && boxes[i]!.top < boxes[first.length]!.bottom - 1,
    );
    seen.add(first.length);
    expect(second.length, `${scale}: more than one row`).toBeGreaterThan(0);

    for (const from of first) {
      await hits.nth(from).focus();
      await page.keyboard.press('ArrowDown');
      const below = nearestIn(boxes, second, boxes[from]!.centre);
      await expect(
        hits.nth(below),
        `${scale}: down from ${from} reaches the card below`,
      ).toBeFocused();
      await page.keyboard.press('ArrowUp');
      const above = nearestIn(boxes, first, boxes[below]!.centre);
      await expect(
        hits.nth(above),
        `${scale}: up from ${below} reaches the card above`,
      ).toBeFocused();
    }
    await hits.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(hits.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(hits.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(hits.first()).toBeFocused();
  }
  expect(seen.size, 'larger text lays the grid out in other rows').toBe(2);
});

test('every screen sets its page title', async ({ context, page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the titles are the same in every project');
  await page.goto('/#/');
  await expect(page).toHaveTitle(APP);
  for (const hash of [
    '#/settings',
    '#/about',
    '#/how-to-play',
    '#/rules/goal',
    '#/history',
    '#/stats',
    '#/join',
    '#/local/host',
    '#/tutorial',
  ]) {
    await page.goto(`/${hash}`);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    await expect(page, hash).toHaveTitle(`${(await heading.innerText()).trim()} · ${APP}`);
  }

  const { guest } = await openTable(context);
  await expect.poll(async () => (await snapshot(guest)).legal.length).toBeGreaterThan(0);
  await expect(guest).toHaveTitle(`Round 1 · Your move · ${APP}`);
  const plan = (await snapshot(guest)).legal[0]!;
  await perform(guest, plan);
  await expect(guest).toHaveTitle(`Round 1 · Waiting · ${APP}`);
});

/** Presses a key that moves nothing, so the page's next focus counts as from the keyboard. */
async function useKeyboard(page: Page): Promise<void> {
  await page.keyboard.press('Shift');
}

/** Whether `part` is drawn with an underline. */
const underlined = (part: Locator): Promise<boolean> =>
  part.evaluate((element) => getComputedStyle(element).textDecorationLine.includes('underline'));

test('phase focus targets show a focus indicator', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard focus at a fixed size');
  for (const [id, selector] of [
    ['table-plan-sealed', '[data-testid="phase-instruction"]'],
    ['game-over', '[data-focus="game-over"]'],
    ['table-paused', '[data-focus="paused"]'],
    ['table-plan-sealed', 'h1'],
  ] as const) {
    await page.goto('about:blank');
    await openGalleryEntry(page, id);
    const part = page.locator(selector).first();
    await part.evaluate((element) => (element as HTMLElement).blur());
    expect(await underlined(part), `${id} ${selector}: not underlined at rest`).toBe(false);
    await useKeyboard(page);
    await part.focus();
    expect(await part.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
    expect(await underlined(part), `${id} ${selector}: underlined on keyboard focus`).toBe(true);
  }
});

test('forced colours keep a focus indicator on ringed and phase-focus elements', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard focus at a fixed size');
  await page.emulateMedia({ forcedColors: 'active' });
  await openGalleryEntry(page, 'tutorial-plan');
  const knight = page.getByTestId('plan-character-knight');
  await expect(knight).toHaveClass(/\bcoach-ring\b/);
  const outline = (): Promise<string> =>
    knight.evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(await outline()).toBe('dashed');
  await useKeyboard(page);
  await knight.focus();
  expect(await knight.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
  expect(await outline(), 'focus turns the ring solid').toBe('solid');

  const instruction = page.getByTestId('phase-instruction');
  await useKeyboard(page);
  await instruction.focus();
  expect(await underlined(instruction), 'the instruction keeps its underline').toBe(true);
});

test('a tap on a hand card moves focus to the targets without scrolling the plan', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'measured at a fixed size');
  await page.setViewportSize({ width: 360, height: 640 });
  await openGalleryEntry(page, 'table-plan-none-chosen');
  await page.evaluate(async () => {
    document.documentElement.style.setProperty('--text-scale', '1.5');
    for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
  });
  const hand = page.getByTestId('plan-characters');
  // The plan's scrolling box, scrolled to the hand at its foot.
  const before = await hand.evaluate((element) => {
    let box: Element | null = element.parentElement;
    while (
      box !== null &&
      !(
        box.scrollHeight > box.clientHeight + 1 &&
        /auto|scroll/.test(getComputedStyle(box).overflowY)
      )
    ) {
      box = box.parentElement;
    }
    if (box === null) return null;
    box.setAttribute('data-scroller', '');
    box.scrollTop = box.scrollHeight;
    return box.scrollTop;
  });
  expect(before, 'the plan scrolls at 150 % text').not.toBeNull();
  expect(before).toBeGreaterThan(0);
  await hand.locator('.hit:not([aria-disabled="true"])').first().click();
  await expect(firstAllowedTarget(page)).toBeFocused();
  expect(await page.locator('[data-scroller]').evaluate((box) => box.scrollTop)).toBe(before);
});
