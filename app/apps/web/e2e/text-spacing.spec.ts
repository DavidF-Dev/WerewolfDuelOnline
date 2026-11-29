import { expect, test, type Page } from '@playwright/test';
import {
  LANGUAGES,
  inLanguage,
  inLanguageTitle,
  openGalleryEntry,
  type Language,
} from './gallery-entries.js';

/** The user style of WCAG 1.4.12, as a text-spacing bookmarklet applies it to a loaded page. */
const TEXT_SPACING = `
  * {
    letter-spacing: 0.12em !important;
    line-height: 1.5 !important;
    word-spacing: 0.16em !important;
  }
  p {
    margin-bottom: 2em !important;
  }
`;

/** Gallery entries that draw cards: every card at each size, and the rules' character list. */
const CARD_ENTRIES = ['cards', 'rules-characters'];

/** Table entries that draw the hand, the target grid, the sides or the set-aside card. */
const TABLE_ENTRIES = [
  'table-plan',
  'table-plan-badge-hand',
  'table-reveal-hourglasses',
  'table-showdown',
  'table-round-summary',
  'tutorial-plan',
  'replay-showdown',
];

/** How the letters are spaced out: by a reader's own style, or by the app's extra spacing setting. */
const SPACINGS = [
  { name: 'the WCAG text-spacing override', setting: false },
  { name: 'the extra spacing setting', setting: true },
] as const;

type Spacing = (typeof SPACINGS)[number];

/** Opens `id` in `lang`, spaces its text out and waits until labels are fitted again. */
async function openSpaced(page: Page, id: string, lang: Language, spacing: Spacing): Promise<void> {
  await openGalleryEntry(page, id, inLanguage(lang));
  if (spacing.setting) {
    await page.evaluate(() => document.documentElement.setAttribute('data-spacing', 'extra'));
  } else {
    await page.addStyleTag({ content: TEXT_SPACING });
  }
  await settle(page);
}

const settle = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
  });

/**
 * Every piece of card text cut off: each text node in a card face must lie inside every box
 * between it and the face, the face included, that clips what overflows it.
 */
const clipped = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const where = (face: Element): string => {
      const card = face.closest('[data-card]') as HTMLElement | null;
      const named = face.querySelector('[data-part="name"]')?.textContent ?? '?';
      const size = ['large', 'medium', 'target'].find((s) => face.classList.contains(s));
      const popover = face.closest('[data-part="popover"]') === null ? '' : ' (enlarged)';
      return `${card?.dataset['card'] ?? named} at ${size}${popover}`;
    };
    for (const face of Array.from(document.querySelectorAll('[data-part="face"]'))) {
      if (face.getBoundingClientRect().width === 0) continue;
      const walker = document.createTreeWalker(face, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent?.trim() ?? '';
        if (text === '') continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = Array.from(range.getClientRects());
        for (let at = node.parentElement; at !== null; at = at.parentElement) {
          const style = getComputedStyle(at);
          if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
            const box = at.getBoundingClientRect();
            const zoom = at.currentCSSZoom || 1;
            const left = box.left + parseFloat(style.borderLeftWidth) * zoom;
            const right = box.right - parseFloat(style.borderRightWidth) * zoom;
            const top = box.top + parseFloat(style.borderTopWidth) * zoom;
            const bottom = box.bottom - parseFloat(style.borderBottomWidth) * zoom;
            // Each axis clips on its own: a box clipped only sideways lets glyphs rise above its lines.
            const sideways = style.overflowX !== 'visible';
            const upright = style.overflowY !== 'visible';
            // A tight line height lets a glyph's box poke past its line, so lines are counted in
            // the box when their middle is, and the box must hold all its lines.
            const spills = upright && at.scrollHeight > at.clientHeight + 1;
            const out = rects.some((r) => {
              if (r.width === 0) return false;
              const middle = (r.top + r.bottom) / 2;
              return (
                (sideways && (r.left < left - 0.5 || r.right > right + 0.5)) ||
                (upright && (middle < top || middle > bottom)) ||
                (spills && r.bottom > bottom + 0.5)
              );
            });
            if (out) {
              found.push(`"${text.slice(0, 24)}" of ${where(face)} is cut`);
              break;
            }
          }
          if (at === face) break;
        }
      }
    }
    return found;
  });

for (const lang of LANGUAGES) {
  for (const spacing of SPACINGS) {
    test(
      inLanguageTitle(`card text is never clipped under ${spacing.name}`, lang),
      async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        for (const id of CARD_ENTRIES) {
          await openSpaced(page, id, lang, spacing);
          expect(await clipped(page), `${id} at 360 px`).toEqual([]);
        }
        await page.setViewportSize({ width: 320, height: 640 });
        for (const id of TABLE_ENTRIES) {
          await openSpaced(page, id, lang, spacing);
          expect(await clipped(page), `${id} at 320 px`).toEqual([]);
        }
      },
    );

    test(
      inLanguageTitle(`enlarged cards are never clipped under ${spacing.name}`, lang),
      async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop', 'keyboard focus at a fixed size');
        await page.setViewportSize({ width: 360, height: 640 });
        await openSpaced(page, 'cards', lang, spacing);
        const popover = page.locator('[data-part="popover"] [data-part="face"]');
        const seen = new Set<string>();
        for (let press = 0; press < 80; press++) {
          await page.keyboard.press('Tab');
          if ((await popover.count()) === 0) continue;
          await settle(page);
          seen.add((await popover.locator('[data-part="name"]').textContent()) ?? '');
          expect(await clipped(page), `after ${press + 1} presses`).toEqual([]);
        }
        // Every character's enlarged card, and the Fool's, was looked at.
        expect(seen.size).toBe(9);
      },
    );
  }
}
