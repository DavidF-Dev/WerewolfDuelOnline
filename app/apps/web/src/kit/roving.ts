export interface RovingOptions {
  /** Selects the group's items among the group's descendants, in their order. */
  items: string;
  /** How many items each row holds; without it, every arrow key moves along one line. */
  columns?: () => number;
  /** Up and Down go to the item in the row above or below whose centre is nearest across, by layout. */
  vertical?: 'nearest';
}

let movingFocus = false;

/** Focuses `element` as the app, rather than the person, moving focus there. */
export function focusByApp(element: HTMLElement, options?: FocusOptions): void {
  movingFocus = true;
  try {
    element.focus(options);
  } finally {
    movingFocus = false;
  }
}

/** Whether the focus now moving was moved by `focusByApp`; true only while its focus events run. */
export const focusedByApp = (): boolean => movingFocus;

/** How much nearer across, in pixels, an item must be to win over an earlier one. */
const TIE = 0.5;

const middle = (box: DOMRect): { x: number; y: number } => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});

/**
 * The index of the item in the row next to `items[at]`, below it when `down` and above it otherwise,
 * whose centre is nearest across, the earlier on a tie; -1 when there is no such row. Rows are found
 * by the items' centres, so an item drawn scaled about its centre stays in its row.
 */
export function nearestInNextRow(items: ArrayLike<Element>, at: number, down: boolean): number {
  const from = items[at]!.getBoundingClientRect();
  const here = middle(from);
  const centres = Array.from(items, (item) => middle(item.getBoundingClientRect()));
  const beyond = centres.flatMap((centre, i) =>
    (down ? centre.y > from.bottom : centre.y < from.top) ? [i] : [],
  );
  if (beyond.length === 0) return -1;
  const closest = (down ? Math.min : Math.max)(...beyond.map((i) => centres[i]!.y));
  let best = -1;
  for (const i of beyond) {
    if (Math.abs(centres[i]!.y - closest) > from.height / 2) continue;
    const across = Math.abs(centres[i]!.x - here.x);
    if (best < 0 || across < Math.abs(centres[best]!.x - here.x) - TIE) best = i;
  }
  return best;
}

/**
 * Makes `node` one Tab stop whose items the arrow keys move between, by rows and columns when there
 * are columns, with Home and End going to the first and last. Items that can't be chosen are reached
 * too. The Tab stop is the item last focused, or the first that can be chosen until one is. Returns
 * a function that stops it.
 */
export function roving(node: HTMLElement, opts: RovingOptions): () => void {
  let current: Element | undefined;
  const list = (): HTMLElement[] => Array.from(node.querySelectorAll<HTMLElement>(opts.items));

  function sync(): void {
    const items = list();
    const stop =
      current !== undefined && items.includes(current as HTMLElement)
        ? current
        : (items.find((item) => item.getAttribute('aria-disabled') !== 'true') ?? items[0]);
    for (const item of items) {
      const wanted = item === stop ? '0' : '-1';
      if (item.getAttribute('tabindex') !== wanted) item.setAttribute('tabindex', wanted);
    }
  }

  function focusin(event: FocusEvent): void {
    if (!list().includes(event.target as HTMLElement)) return;
    current = event.target as Element;
    sync();
  }

  function keydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const items = list();
    const at = items.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const vertical = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    const row = opts.columns?.() ?? 1;
    const to =
      vertical && opts.vertical === 'nearest'
        ? nearestInNextRow(items, at, event.key === 'ArrowDown')
        : {
            ArrowRight: at + 1,
            ArrowLeft: at - 1,
            ArrowDown: at + row,
            ArrowUp: at - row,
            Home: 0,
            End: items.length - 1,
          }[event.key];
    const item = to === undefined ? undefined : items[to];
    // A key that leads past the ends keeps its own meaning, such as scrolling.
    if (item === undefined) return;
    event.preventDefault();
    item.focus();
  }

  node.setAttribute('data-roving', '');
  sync();
  const watch = new MutationObserver(sync);
  watch.observe(node, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-disabled'],
  });
  node.addEventListener('focusin', focusin);
  node.addEventListener('keydown', keydown);
  return () => {
    watch.disconnect();
    node.removeEventListener('focusin', focusin);
    node.removeEventListener('keydown', keydown);
    node.removeAttribute('data-roving');
  };
}
