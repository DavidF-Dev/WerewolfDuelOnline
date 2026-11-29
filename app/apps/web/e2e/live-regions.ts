import { expect, type Page } from '@playwright/test';

/** One change a live region announced: the region's test id (or role), its new text, and when. */
export interface LiveChange {
  region: string;
  text: string;
  /** Milliseconds since the page loaded. */
  at: number;
}

declare global {
  interface Window {
    __liveRegions?: LiveChange[];
  }
}

/**
 * Watches every live region of the page, as a screen reader would hear it: a log gives each line
 * added to it, any other region its whole text after each change. Text inside `aria-hidden` is left
 * out, as is a region's text when the region itself is newly drawn, which screen readers don't read.
 */
function watchLiveRegions(): void {
  if (window.__liveRegions !== undefined) return;
  const changes: LiveChange[] = [];
  window.__liveRegions = changes;
  const LIVE = '[aria-live]:not([aria-live="off"]), [role="log"], [role="status"], [role="alert"]';

  const spoken = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
    if (node instanceof Element && node.getAttribute('aria-hidden') === 'true') return '';
    return Array.from(node.childNodes, spoken).join('');
  };
  const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
  const nameOf = (region: Element): string =>
    region.getAttribute('data-testid') ?? region.getAttribute('role') ?? 'live';
  const regionOf = (node: Node): Element | null =>
    (node instanceof Element ? node : node.parentElement)?.closest(LIVE) ?? null;

  const observer = new MutationObserver((records) => {
    const at = performance.now();
    const whole = new Set<Element>();
    const lines: Array<[Element, string]> = [];
    for (const record of records) {
      const region = regionOf(record.target);
      if (region === null) continue;
      if (region.getAttribute('role') === 'log' && record.type === 'childList') {
        for (const added of Array.from(record.addedNodes)) {
          const text = clean(spoken(added));
          if (text !== '') lines.push([region, text]);
        }
      } else if (region.getAttribute('role') !== 'log') {
        whole.add(region);
      }
    }
    for (const [region, text] of lines) changes.push({ region: nameOf(region), text, at });
    for (const region of whole) {
      const text = clean(spoken(region));
      if (text !== '') changes.push({ region: nameOf(region), text, at });
    }
  });
  observer.observe(document, { subtree: true, childList: true, characterData: true });
}

/**
 * Starts recording every live-region change on `page`, now and after each load; returns a
 * function that gives the changes so far, in order.
 */
export async function recordLiveRegions(page: Page): Promise<() => Promise<LiveChange[]>> {
  await page.addInitScript(watchLiveRegions);
  await page.evaluate(watchLiveRegions);
  return () => page.evaluate(() => [...(window.__liveRegions ?? [])]);
}

/** The live regions the app announces through; any other region announcing is a mistake. */
export const KNOWN_REGIONS: readonly string[] = [
  'announcer',
  'game-announcement',
  'phase-announcement',
  'problem',
  'replay-announcement',
  // The reveal's initiative once Hourglasses are placed.
  'effective-initiative',
  // The waiting screens before the table opens, and the online connection's state.
  'host-status',
  'join-status',
  'connection-phase',
];

/** Fails if anything but the known live regions has announced, such as the instruction itself. */
export async function expectOnlyKnownRegions(read: () => Promise<LiveChange[]>): Promise<void> {
  const others = (await read()).filter((change) => !KNOWN_REGIONS.includes(change.region));
  expect(others, 'only the known live regions announce').toEqual([]);
}
