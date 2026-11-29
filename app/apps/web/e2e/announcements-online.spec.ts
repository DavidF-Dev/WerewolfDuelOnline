import { expect, test, type Page } from '@playwright/test';
import {
  FULL_GAME_TIMEOUT_MS,
  mulberry32,
  openOnlineTable,
  playToEnd,
  roomSeed,
  snapshot,
} from './game.js';
import { expectOnlyKnownRegions, recordLiveRegions, type LiveChange } from './live-regions.js';

type Reader = () => Promise<LiveChange[]>;

/**
 * The log lines `page` should have read out, in order: every event from the first plan on, less
 * those of this seat's own commands, as the game log words them.
 */
async function expectedLines(page: Page): Promise<string[]> {
  const events = await page.evaluate(() => {
    const s = window.__wwd!.state();
    return s.events.map(([seq, event]) => {
      const kind = event.kind as unknown as Record<string, { seat?: string }>;
      const name = Object.keys(kind)[0]!;
      return { seq, name, seat: kind[name]?.seat ?? null, mine: s.seat };
    });
  });
  const OWN = [
    'plan_submitted',
    'hourglasses_placed',
    'potion_target_chosen',
    'next_round_requested',
    'resigned',
  ];
  const first = events.findIndex((event) => event.name === 'plan_submitted');
  await page.getByTestId('log-toggle').click();
  const drawer = page.getByTestId('event-log');
  await expect(drawer).toBeVisible();
  const lines: string[] = [];
  for (const event of events.slice(first)) {
    if (OWN.includes(event.name) && event.seat === event.mine) continue;
    const text = await drawer.getByTestId(`log-${event.seq}`).textContent();
    lines.push((text ?? '').replace(/\s+/g, ' ').trim());
  }
  await page.getByTestId('log-drawer').getByRole('button', { name: 'Close' }).click();
  return lines;
}

test('a two-round online game announces each thing once, in order', async ({ browser }) => {
  test.setTimeout(FULL_GAME_TIMEOUT_MS);
  const readers = new Map<Page, Reader>();
  const t = await openOnlineTable(browser, roomSeed(91), async (page) => {
    readers.set(page, await recordLiveRegions(page));
  });
  await playToEnd(t, {
    random: mulberry32(91),
    catchUp: true,
    until: (s) => s.status === 'game_over' || s.round >= 3,
  });
  for (const page of [t.host, t.guest]) {
    const next = page.getByTestId('phase-bar').getByTestId('showdown-next');
    while (await next.isVisible()) await next.click();
    await page.waitForTimeout(500);
    const changes = await readers.get(page)!();
    const of = (region: string): string[] =>
      changes.filter((change) => change.region === region).map((change) => change.text);

    const { seat } = await snapshot(page);
    expect(of('game-announcement'), 'the start, once').toEqual([
      `Game started. You are ${seat === 'p0' ? 'Player 1' : 'Player 2'}, round 1. Choose a character and its targets, then seal your plan.`,
    ]);
    expect(of('announcer'), 'every event once, in the order played').toEqual(
      await expectedLines(page),
    );
    const instructions = of('phase-announcement');
    instructions.forEach((text, i) => {
      expect(text, `instruction ${i} differs from the one before`).not.toBe(instructions[i - 1]);
    });
    await expectOnlyKnownRegions(readers.get(page)!);
  }
});
