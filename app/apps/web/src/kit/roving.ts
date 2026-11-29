export interface RovingOptions {
  /** Selects the group's items among the group's descendants, in their order. */
  items: string;
  /** How many items each row holds; without it, every arrow key moves along one line. */
  columns?: () => number;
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

/** How many of `items` sit in the first row as they are laid out, at least one. */
export function laidOutColumns(items: ArrayLike<Element>): number {
  const bottom = items[0]?.getBoundingClientRect().bottom ?? 0;
  let count = 1;
  while (count < items.length && items[count]!.getBoundingClientRect().top < bottom - 1) count++;
  return count;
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
    const row = opts.columns?.() ?? 1;
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at + row,
      ArrowUp: at - row,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    const item = to === undefined ? undefined : items[to];
    // A key that leads past the ends keeps its own meaning, such as scrolling.
    if (at < 0 || item === undefined) return;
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
