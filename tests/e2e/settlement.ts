/** Where things stand on the result screen. */
import type { Page } from '@playwright/test';

/** What `fits` gives if everything can be read without scrolling, and nothing lies on something else or leaves the panel. */
export const FITS = { cutOff: [], overlap: [] };

export const fits = (page: Page) =>
  page.getByTestId('result').evaluate((result) => {
    type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
    const meet = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const find = (selector: string) => [...result.querySelectorAll<HTMLElement>(selector)];

    // Every text, picture and button. A name that is too long is cut at the edge of its own box.
    const things: { name: string; box: Box }[] = find('button, img, .tile.back').map((element) => ({ name: element.className || element.tagName, box: element.getBoundingClientRect() }));
    const walker = document.createTreeWalker(result, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const own = node.parentElement!.getBoundingClientRect();
      if (node.textContent!.trim()) things.push({ name: node.textContent!, box: { left: box.left, right: Math.min(box.right, own.right), top: box.top, bottom: box.bottom } });
    }
    const blocks = ['header', '.wins', '.changes', '.point-lines', '.chip-lines', 'footer > *', '.win > *', '.shown > *', '.row-of-discards > *'].flatMap(find).map((element) => ({
      name: element.className || element.tagName,
      element,
      box: element.getBoundingClientRect(),
    }));
    const apart = (a: Element, b: Element) => !a.contains(b) && !b.contains(a);
    const panel = result.getBoundingClientRect();
    return {
      cutOff: [
        ...find('.wins').filter((wins) => wins.scrollHeight > wins.clientHeight || wins.scrollWidth > wins.clientWidth).map((wins) => `the hands: ${wins.scrollWidth}×${wins.scrollHeight} in ${wins.clientWidth}×${wins.clientHeight}`),
        ...things.filter(({ box }) => box.left < panel.left || box.right > panel.right || box.top < panel.top || box.bottom > panel.bottom).map(({ name }) => name),
      ],
      overlap: blocks.flatMap((a, i) => blocks.slice(i + 1).filter((b) => apart(a.element, b.element) && meet(a.box, b.box)).map((b) => `${a.name} and ${b.name}`)),
    };
  });
