/**
 * The text a screen reader reads from `element`: its text, less every part marked
 * `aria-hidden="true"`, with runs of white space collapsed to one space.
 */
export function spokenText(element: Element): string {
  let text = '';
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.nodeValue ?? '';
      return;
    }
    if (node instanceof Element && node.getAttribute('aria-hidden') === 'true') return;
    node.childNodes.forEach(walk);
  };
  walk(element);
  return text.replace(/\s+/g, ' ').trim();
}

/** How long a live region just drawn waits before its first text, so screen readers know it first. */
export const FIRST_ANNOUNCEMENT_MS = 250;
