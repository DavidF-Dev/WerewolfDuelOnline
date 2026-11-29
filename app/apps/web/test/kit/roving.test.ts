import { afterEach, describe, expect, it } from 'vitest';
import { focusByApp, focusedByApp, roving } from '../../src/kit/roving.js';

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

/** A group of `n` buttons, the ones at `disabled` marked `aria-disabled`, with roving on it. */
function group(n: number, opts: { columns?: number; disabled?: number[] } = {}) {
  const node = document.createElement('ul');
  for (let i = 0; i < n; i++) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'item';
    button.textContent = String(i);
    if (opts.disabled?.includes(i)) button.setAttribute('aria-disabled', 'true');
    li.append(button);
    node.append(li);
  }
  const before = document.createElement('button');
  before.textContent = 'before';
  document.body.append(before, node);
  const columns = opts.columns;
  stop = roving(node, {
    items: '.item',
    columns: columns === undefined ? undefined : () => columns,
  });
  const items = Array.from(node.querySelectorAll<HTMLElement>('.item'));
  return { node, items, before };
}

function press(
  key: string,
  target: Element = document.activeElement ?? document.body,
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

const stops = (items: HTMLElement[]): number[] =>
  items.flatMap((item, i) => (item.tabIndex === 0 ? [i] : []));

const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe('roving', () => {
  it('leaves one Tab stop, the first item that can be chosen', () => {
    const { items, node } = group(4, { disabled: [0] });
    expect(stops(items)).toEqual([1]);
    expect(node.hasAttribute('data-roving')).toBe(true);
  });

  it('falls back to the first item when none can be chosen', () => {
    const { items } = group(3, { disabled: [0, 1, 2] });
    expect(stops(items)).toEqual([0]);
  });

  it('moves along one line with every arrow key, and stops at the ends', () => {
    const { items } = group(3);
    items[0]!.focus();
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items[1]);
    press('ArrowDown');
    expect(document.activeElement).toBe(items[2]);
    press('ArrowRight');
    expect(document.activeElement).toBe(items[2]);
    press('ArrowUp');
    expect(document.activeElement).toBe(items[1]);
    press('ArrowLeft');
    press('ArrowLeft');
    expect(document.activeElement).toBe(items[0]);
    expect(stops(items)).toEqual([0]);
  });

  it('leaves a key that leads past the ends to the page, such as for scrolling', () => {
    const { items } = group(3, { columns: 2 });
    items[0]!.focus();
    expect(press('ArrowLeft').defaultPrevented, 'Left on the first item').toBe(false);
    expect(press('ArrowUp').defaultPrevented, 'Up on the first row').toBe(false);
    items[2]!.focus();
    expect(press('ArrowRight').defaultPrevented, 'Right on the last item').toBe(false);
    expect(press('ArrowDown').defaultPrevented, 'Down on the last row').toBe(false);
    expect(document.activeElement).toBe(items[2]);
  });

  it('moves by rows and columns when there are columns', () => {
    const { items } = group(7, { columns: 3 });
    items[1]!.focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(items[4]);
    press('ArrowRight');
    expect(document.activeElement).toBe(items[5]);
    // No card below the end of a short last row: focus stays.
    press('ArrowDown');
    expect(document.activeElement).toBe(items[5]);
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(items[2]);
    press('ArrowRight');
    expect(document.activeElement, 'the row wraps on to the next').toBe(items[3]);
  });

  it('goes to the ends with Home and End', () => {
    const { items } = group(5, { columns: 2 });
    items[2]!.focus();
    press('End');
    expect(document.activeElement).toBe(items[4]);
    press('Home');
    expect(document.activeElement).toBe(items[0]);
  });

  it('reaches items that cannot be chosen, which stay aria-disabled', () => {
    const { items } = group(3, { disabled: [1] });
    items[0]!.focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(items[1]);
    expect(items[1]!.getAttribute('aria-disabled')).toBe('true');
    press('End');
    press('ArrowLeft');
    expect(document.activeElement).toBe(items[1]);
  });

  it('remembers the last item as its Tab stop', () => {
    const { items, before } = group(4);
    items[0]!.focus();
    press('ArrowRight');
    press('ArrowRight');
    before.focus();
    expect(stops(items)).toEqual([2]);
    // A click or a focus moved there by the app is remembered too.
    items[3]!.focus();
    before.focus();
    expect(stops(items)).toEqual([3]);
  });

  it('keeps the remembered item while the items change, and takes in new ones', async () => {
    const { items, node } = group(3);
    items[2]!.focus();
    items[0]!.setAttribute('aria-disabled', 'true');
    const extra = document.createElement('button');
    extra.className = 'item';
    node.append(extra);
    await flush();
    expect(extra.tabIndex).toBe(-1);
    expect(stops(items)).toEqual([2]);
  });

  it('follows the first item that can be chosen until one is focused', async () => {
    const { items } = group(3, { disabled: [0, 1] });
    expect(stops(items)).toEqual([2]);
    items[0]!.removeAttribute('aria-disabled');
    await flush();
    expect(stops(items)).toEqual([0]);
  });

  it('ignores keys with a modifier and keys from outside an item', () => {
    const { items, node } = group(3);
    items[0]!.focus();
    const modified = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    items[0]!.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(items[0]);
    expect(press('ArrowRight', node).defaultPrevented).toBe(false);
  });

  it('stops handling keys when it stops', () => {
    const { items } = group(3);
    stop?.();
    stop = undefined;
    items[0]!.focus();
    expect(press('ArrowRight').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(items[0]);
  });
});

describe('focusByApp', () => {
  it('marks the focus it moves as moved by the app while the focus event runs', () => {
    const button = document.createElement('button');
    document.body.append(button);
    let during: boolean | undefined;
    button.addEventListener('focus', () => (during = focusedByApp()));
    focusByApp(button);
    expect(document.activeElement).toBe(button);
    expect(during).toBe(true);
    expect(focusedByApp()).toBe(false);
  });
});
