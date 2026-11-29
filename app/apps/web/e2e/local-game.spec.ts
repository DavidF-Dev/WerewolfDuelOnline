import { expect, test } from '@playwright/test';
import {
  isPlan,
  expectGameOver,
  mulberry32,
  openTable,
  perform,
  playToEnd,
  resign,
  snapshot,
  tabTo,
  targetId,
} from './game.js';

const PRINTED_ORDER = [
  'hunter',
  'wolf_king',
  'knight',
  'wolfen',
  'seer',
  'witch',
  'wolf_beauty',
  'villager',
  'fool',
];

test('resign ends a local game', async ({ context }) => {
  const table = await openTable(context);
  await expect.poll(async () => (await snapshot(table.guest)).status).toBe('playing');
  await resign(table.guest);
  await expectGameOver(table);
  await expect(table.host.getByTestId('game-over-result')).toHaveText(/resigned/);
  await expect(table.guest.getByTestId('game-over-result')).toHaveText(/resigned/);
  await expect(table.guest.getByTestId('problem')).toHaveText('');
});

test('two tabs play a full game', async ({ context }) => {
  const table = await openTable(context);
  await playToEnd(table, { random: mulberry32(1) });
  await expectGameOver(table);
});

test('guest never receives the host hand', async ({ context }) => {
  const table = await openTable(context);
  let checked = 0;
  await playToEnd(table, {
    random: mulberry32(2),
    afterStep: async (_step, { guest, host }) => {
      for (const page of [guest, host]) {
        const s = await snapshot(page);
        expect(s.otherHand).toBeNull();
        expect(s.sawOtherHand, 'no hand_dealt for the other seat').toBe(false);
        if (s.otherPlan === 'revealed') expect(s.plansRevealed).toBeGreaterThanOrEqual(s.round);
        else expect(['none', 'hidden']).toContain(s.otherPlan);
      }
      checked += 1;
    },
  });
  expect(checked).toBeGreaterThan(0);
  await expectGameOver(table);
});

test('guest reload resumes at the same seat', async ({ context }) => {
  const table = await openTable(context);
  let reloaded = false;
  let seat: string | null = null;
  await playToEnd(table, {
    random: mulberry32(3),
    // In round 2 the host waits until the guest has sealed and reloaded, so hidden state is outstanding.
    hold: (page, s) => page === table.host && !reloaded && s.round === 2,
    afterStep: async (_step, { guest, host }) => {
      if (reloaded) return;
      const before = await snapshot(guest);
      if (before.round !== 2 || before.myPlan === 'none') return;
      expect((await snapshot(host)).myPlan).toBe('none');
      seat = before.seat;
      await guest.reload();
      await expect(guest.getByTestId('table')).toBeVisible();
      await expect.poll(async () => (await snapshot(guest)).seat).toBe(seat);
      await expect.poll(async () => (await snapshot(guest)).myPlan).not.toBe('none');
      reloaded = true;
    },
  });
  expect(reloaded).toBe(true);
  await expectGameOver(table);
});

test('guest seals a plan with the keyboard alone', async ({ context }) => {
  const { host, guest } = await openTable(context);
  await expect.poll(async () => (await snapshot(guest)).legal.length).toBeGreaterThan(0);

  const plans = (await snapshot(guest)).legal.filter(isPlan).map((cmd) => cmd.submit_plan);
  // A character target, since the app chooses a lone Fool itself.
  const plan = plans.find((p) => p.targets.some((t) => t !== 'fool')) ?? plans[0];
  expect(plan).toBeDefined();
  if (plan === undefined) return;

  // Entering the plan gives no card focus, so no large card covers the table.
  const focused = await guest.evaluate(
    () => (document.activeElement as HTMLElement | null)?.dataset['testid'] ?? '',
  );
  expect(focused).not.toMatch(/^(plan-character|target)-/);
  await expect(guest.locator('[data-part="popover"]')).toHaveCount(0);

  await tabTo(guest, `plan-character-${plan.character}`);
  await guest.keyboard.press('Space');
  await expect(guest.getByTestId(`plan-character-${plan.character}`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // The targets are listed in printed order, which is the tab order; Tab wraps round to them.
  const targets = plan.targets
    .map(targetId)
    .sort((a, b) => PRINTED_ORDER.indexOf(a) - PRINTED_ORDER.indexOf(b));
  for (const target of targets) {
    await tabTo(guest, `target-${target}`);
    await guest.keyboard.press('Space');
    await expect(guest.getByTestId(`target-${target}`)).toHaveAttribute('aria-pressed', 'true');
  }

  await tabTo(guest, 'seal-plan');
  await expect(guest.getByTestId('seal-plan')).toBeFocused();
  await guest.keyboard.press('Enter');

  // The confirmation opens on its safe answer; the confirm button sits just before it.
  await expect(guest.getByTestId('confirm-no')).toBeFocused();
  await guest.keyboard.press('Shift+Tab');
  await expect(guest.getByTestId('confirm-yes')).toBeFocused();
  await guest.keyboard.press('Enter');

  await expect(guest.getByTestId('plan-builder')).toBeHidden();

  // The host's plan completes the round, which shows the sealed plan reached the referee.
  const hostPlan = (await snapshot(host)).legal.find(isPlan);
  expect(hostPlan).toBeDefined();
  if (hostPlan === undefined) return;
  const before = (await snapshot(guest)).lastSeq;
  await perform(host, hostPlan);
  await expect.poll(async () => (await snapshot(guest)).lastSeq).toBeGreaterThan(before);
});

test('switching language mid-game re-renders the table and the log', async ({ context }) => {
  const { host } = await openTable(context);
  await expect.poll(async () => (await snapshot(host)).status).toBe('playing');
  // The start is announced shortly after the table opens.
  await expect(host.getByTestId('game-announcement')).not.toBeEmpty();
  // A change of language empties the hidden live regions rather than reword them, so only shown text is compared.
  await host.addStyleTag({
    content:
      '[data-testid="table"] .visually-hidden:is([role="log"], [role="status"]) { display: none !important; }',
  });
  await host.getByTestId('log-toggle').click();
  const log = host.getByTestId('log-drawer');
  await expect(log.locator('li').first()).toBeVisible();
  const english = await host.getByTestId('table').innerText();

  await host.evaluate(() => window.__wwd!.language('pseudo'));
  await expect(log).toBeVisible();
  await expect(log.locator('li').first()).toHaveText(/~/);
  // Every line of text the table shows is now in the pseudo-language, which pads all its words.
  const lines = (await host.getByTestId('table').innerText())
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /\p{L}{2}/u.test(line));
  expect(lines.length).toBeGreaterThan(5);
  expect(lines.filter((line) => !line.includes('~'))).toEqual([]);

  await host.evaluate(() => window.__wwd!.language('de'));
  await expect(host.locator('html')).toHaveAttribute('lang', 'de-DE');
  await host.evaluate(() => window.__wwd!.language('en'));
  await expect(host.locator('html')).toHaveAttribute('lang', 'en-GB');
  expect(await host.getByTestId('table').innerText()).toBe(english);
  expect(
    (await host.getByTestId('game-announcement').textContent())?.trim(),
    'the start is not read again',
  ).toBe('');
  expect((await host.getByTestId('announcer').textContent())?.trim(), 'nor is the log').toBe('');
  expect((await snapshot(host)).status).toBe('playing');
});
