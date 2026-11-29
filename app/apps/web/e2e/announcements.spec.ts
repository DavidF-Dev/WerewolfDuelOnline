import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openGalleryEntry } from './gallery-entries.js';
import { mulberry32, openTable, perform, playToEnd, snapshot, type Table } from './game.js';
import { expectOnlyKnownRegions, recordLiveRegions, type LiveChange } from './live-regions.js';

type Reader = () => Promise<LiveChange[]>;

const SEAT_NAMES = { p0: 'Player 1', p1: 'Player 2' } as const;

/** The texts `region` has announced so far. */
const said = async (read: Reader, region: string): Promise<string[]> =>
  (await read()).filter((change) => change.region === region).map((change) => change.text);

/** Opens a local table whose two pages record their live regions from the start. */
async function recordedTable(context: BrowserContext): Promise<{
  table: Table;
  reader: (page: Page) => Reader;
}> {
  const readers = new Map<Page, Reader>();
  const table = await openTable(context, async (page) => {
    readers.set(page, await recordLiveRegions(page));
  });
  return { table, reader: (page) => readers.get(page)! };
}

/** Plays both seats until round 1 is over on both pages, its results still to step through. */
async function toRoundEnd(table: Table, seed: number): Promise<void> {
  await playToEnd(table, {
    random: mulberry32(seed),
    until: (s) => s.status === 'game_over' || (s.round === 1 && s.legal.includes('next_round')),
  });
}

/** The text of the showdown list's last result, as a screen reader reads it. */
const lastResult = (page: Page): Promise<string> =>
  page
    .getByTestId('showdown-step')
    .last()
    .locator('.text')
    .evaluate((text) => (text.textContent ?? '').replace(/\s+/g, ' ').trim());

test('the game start moves focus to the heading and announces it once', async ({ context }) => {
  const { table, reader } = await recordedTable(context);
  for (const page of [table.host, table.guest]) {
    await expect(page.getByRole('heading', { level: 1, name: 'Round 1' })).toBeFocused();
    const { seat } = await snapshot(page);
    const started = `Game started. You are ${SEAT_NAMES[seat!]}, round 1. Choose a character and its targets, then seal your plan.`;
    await expect.poll(() => said(reader(page), 'game-announcement')).toEqual([started]);
  }
  // Later changes leave the start alone.
  await table.host.waitForTimeout(500);
  for (const page of [table.host, table.guest]) {
    expect(await said(reader(page), 'game-announcement')).toHaveLength(1);
    expect(await said(reader(page), 'phase-announcement'), 'nor is the instruction read').toEqual(
      [],
    );
    await expectOnlyKnownRegions(reader(page));
  }
});

test('showdown results are announced step by step with Next result', async ({ context }) => {
  const { table, reader } = await recordedTable(context);
  await toRoundEnd(table, 11);
  let stepped = 0;
  for (const page of [table.host, table.guest]) {
    const read = reader(page);
    const next = page.getByTestId('phase-bar').getByTestId('showdown-next');
    while (await next.isVisible()) {
      const before = (await said(read, 'announcer')).length;
      await next.click();
      await expect.poll(async () => (await said(read, 'announcer')).length).toBeGreaterThan(before);
      const added = (await said(read, 'announcer')).slice(before);
      if ((await page.getByTestId('round-summary').count()) === 0) {
        // Each press reads out exactly the result it shows.
        expect(added.join(' ')).toBe(await lastResult(page));
      }
      stepped += 1;
    }
    await expectOnlyKnownRegions(read);
  }
  expect(stepped, 'at least one result was stepped to').toBeGreaterThan(0);
});

test('round end is announced once, with the summary', async ({ context }) => {
  const { table, reader } = await recordedTable(context);
  await toRoundEnd(table, 12);
  for (const page of [table.host, table.guest]) {
    const read = reader(page);
    const ends = async (): Promise<string[]> =>
      (await said(read, 'announcer')).filter((line) => /^Round 1 ends/.test(line));
    const next = page.getByTestId('phase-bar').getByTestId('showdown-next');
    while (await next.isVisible()) {
      expect(await ends(), 'not before the summary').toEqual([]);
      await expect(page.getByTestId('round-summary')).toHaveCount(0);
      await next.click();
    }
    await expect(page.getByTestId('round-summary')).toBeVisible();
    await expect.poll(async () => (await ends()).length).toBe(1);
    await page.waitForTimeout(500);
    expect(await ends()).toHaveLength(1);
    await expectOnlyKnownRegions(read);
  }
});

test('an unchanged instruction is not announced again', async ({ context }) => {
  const { table, reader } = await recordedTable(context);
  await toRoundEnd(table, 13);
  for (const page of [table.host, table.guest]) {
    const next = page.getByTestId('phase-bar').getByTestId('showdown-next');
    while (await next.isVisible()) await next.click();
    await expect(page.getByTestId('round-summary')).toBeVisible();
    await page.waitForTimeout(500);
    const instructions = await said(reader(page), 'phase-announcement');
    expect(instructions.filter((text) => text === 'The round is over.').length).toBeLessThan(2);
    instructions.forEach((text, i) => {
      expect(text, `instruction ${i} differs from the one before`).not.toBe(instructions[i - 1]);
    });
    await expectOnlyKnownRegions(reader(page));
  }
});

test('a focused instruction is not also announced', async ({ context }) => {
  const { table, reader } = await recordedTable(context);
  const { guest } = table;
  await expect.poll(async () => (await snapshot(guest)).legal.length).toBeGreaterThan(0);
  const plan = (await snapshot(guest)).legal.find(
    (cmd) => typeof cmd === 'object' && 'submit_plan' in cmd,
  );
  if (plan === undefined) throw new Error('no plan offered');
  await perform(guest, plan);
  const instruction = guest.getByTestId('phase-instruction');
  await expect(instruction).toHaveText('Waiting for your opponent.');
  await expect(instruction).toBeFocused();
  await guest.waitForTimeout(500);
  expect(await said(reader(guest), 'phase-announcement')).not.toContain(
    'Waiting for your opponent.',
  );
  await expectOnlyKnownRegions(reader(guest));
});

test('the tutorial announces one coach sentence per step', async ({ page }) => {
  const read = await recordLiveRegions(page);
  await page.goto('/#/how-to-play');
  // Counts each time focus moves to the instruction, which reads it once.
  await page.evaluate(() => {
    const counted = window as unknown as { instructionFocus: number };
    counted.instructionFocus = 0;
    document.addEventListener('focusin', (event) => {
      const target = event.target as HTMLElement;
      if (target.dataset['testid'] === 'phase-instruction') counted.instructionFocus += 1;
    });
  });
  const focusMoves = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { instructionFocus: number }).instructionFocus);
  await page.getByTestId('how-to-play-start-tutorial').click();
  await expect(page.getByTestId('phase-step')).toBeVisible();
  const instruction = page.getByTestId('phase-instruction');
  const sentence = (): Promise<string> =>
    instruction.evaluate((p) => p.querySelector('.visually-hidden')?.textContent ?? '');

  const steps: Array<{ text: string; focused: boolean }> = [];
  let moves = 0;
  const note = async (): Promise<void> => {
    await page.waitForTimeout(500);
    const now = await focusMoves();
    steps.push({ text: await sentence(), focused: now > moves });
    moves = now;
  };
  const advance = async (n: number): Promise<void> => {
    await expect(page.locator(`[data-coach-step="${n}"]`)).toBeVisible();
    await note();
  };

  await advance(1);
  await page.getByTestId('coach-next').click();
  await advance(2);
  await page.getByTestId('plan-character-knight').click();
  await page.getByTestId('target-wolfen').click();
  await page.getByTestId('seal-plan').click();
  await advance(3);
  await page.getByTestId('place-hourglasses').click();
  await advance(4);
  // The showdown's results follow Next result, one step per press.
  const next = page.getByTestId('showdown-next');
  while (await next.isVisible()) {
    const before = (await said(read, 'announcer')).length;
    await next.click();
    await expect.poll(async () => (await said(read, 'announcer')).length).toBeGreaterThan(before);
  }
  // Caught up, the coach's Next takes focus; the step's text is not read again.
  await expect(page.getByTestId('coach-next')).toBeFocused();
  expect(await focusMoves(), 'focus stays off the step already read').toBe(moves);
  await page.getByTestId('coach-next').click();
  await advance(5);

  const announced = await said(read, 'phase-announcement');
  expect(steps[0]!.focused, 'the first step opens on the heading').toBe(false);
  for (const [i, step] of steps.entries()) {
    expect(
      announced.filter((text) => text === step.text),
      `step ${i + 1} is read once, by focus or by announcement`,
    ).toHaveLength(step.focused ? 0 : 1);
  }
  expect(
    announced.filter((text) => !steps.some((step) => step.text === text)),
    'nothing but whole coach sentences is announced',
  ).toEqual([]);
  await expectOnlyKnownRegions(read);
});

test('a replay step announces its events', async ({ page }) => {
  const read = await recordLiveRegions(page);
  await openGalleryEntry(page, 'replay');
  const next = page.getByTestId('replay-next-step');
  for (let step = 2; step <= 4; step++) {
    await next.click();
    const position = page.getByTestId('replay-position');
    await expect(position).toContainText(`Step ${step} of`);
    const lines = await page
      .getByTestId('replay-log')
      .locator('li')
      .evaluateAll((items) =>
        items.map((item) => (item.textContent ?? '').replace(/\s+/g, ' ').trim()),
      );
    const where = ((await position.textContent()) ?? '').trim();
    const expected = lines.length === 0 ? where : `${where}. ${lines.join(' ')}`;
    await expect.poll(async () => (await said(read, 'replay-announcement')).at(-1)).toBe(expected);
  }
  await expectOnlyKnownRegions(read);
});
