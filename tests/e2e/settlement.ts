/** Where things stand on the result screen, and when they come. */
import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';

/** What `fits` gives if everything can be read without scrolling, and nothing lies on something else or leaves the panel. */
export const FITS = { cutOff: [], overlap: [] };

export const fits = (page: Page) =>
  page.getByTestId('result').evaluate((result) => {
    type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
    const meet = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const find = (selector: string) => [...result.querySelectorAll<HTMLElement>(selector)];

    // Every text, picture and button. A name that is too long is cut at the edge of its own box.
    const strayed: string[] = [];
    const things: { name: string; box: Box }[] = find('button, img, .tile.back').map((element) => ({ name: element.className || element.tagName, box: element.getBoundingClientRect() }));
    const walker = document.createTreeWalker(result, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const own = node.parentElement!.getBoundingClientRect();
      const row = node.parentElement!.closest('tr')?.getBoundingClientRect();
      if (row && node.textContent!.trim() && (box.top < row.top - 0.5 || box.bottom > row.bottom + 0.5 || box.left < row.left - 0.5)) strayed.push(`${node.textContent} is not in its row`);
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
        ...strayed,
        ...find('.wins').filter((wins) => wins.scrollHeight > wins.clientHeight || wins.scrollWidth > wins.clientWidth).map((wins) => `the hands: ${wins.scrollWidth}×${wins.scrollHeight} in ${wins.clientWidth}×${wins.clientHeight}`),
        ...things.filter(({ box }) => box.left < panel.left || box.right > panel.right || box.top < panel.top || box.bottom > panel.bottom).map(({ name }) => name),
      ],
      overlap: blocks.flatMap((a, i) => blocks.slice(i + 1).filter((b) => apart(a.element, b.element) && meet(a.box, b.box)).map((b) => `${a.name} and ${b.name}`)),
    };
  });

/** South wins on 4s with Pinfu and All Simples: 2,000 from East. */
export const RON: Deal = { hands: ['4s147m369p28s1235z', '234678m234p56s88s', JUNK[2], '19m169p19s123467z'], draws: '9p', dora: '4z' };

type Part = 'hand' | 'value' | 'changes' | 'button' | `hand ${number}` | `value ${number}`;

/**
 * Watches the page until the button is there: when each part came, in milliseconds after the result, and what moved in
 * the meantime. Start it before the hand ends.
 */
export const watch = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ order: string[]; at: Record<string, number>; moved: string[]; timer: boolean }>((resolve) => {
        const at: Record<string, number> = {};
        const order: string[] = [];
        let places: Map<Element, string> | null = null;
        let start = 0;
        let timer = true;
        const seen = (element: Element | null) => element !== null && element.closest('.later') === null;
        const look = () => {
          const result = document.querySelector('[data-testid="result"]');
          if (!result) return void setTimeout(look, 5);
          const where = () => new Map([...result.querySelectorAll('*')].map((element) => [element, JSON.stringify(element.getBoundingClientRect())]));
          places ??= ((start = performance.now()), where());
          const parts: [string, boolean][] = [...result.querySelectorAll('.win')].flatMap((win, i): [string, boolean][] => [
            [i ? `hand ${i + 1}` : 'hand', seen(win)],
            [i ? `value ${i + 1}` : 'value', seen(win.querySelector('.value'))],
          ]);
          parts.push(['changes', seen(result.querySelector('aside'))], ['button', result.querySelector('.next:not(.unseen) button') !== null]);
          for (const [name, there] of parts) {
            if (!there || name in at) continue;
            at[name] = performance.now() - start;
            order.push(name);
          }
          timer &&= /^Continues in \d+ s$/.test(result.querySelector('[role="timer"]')?.textContent ?? '');
          if (!('button' in at)) return void setTimeout(look, 10);
          const after = where();
          const moved = [...places].filter(([element, place]) => after.get(element) !== place).map(([element]) => element.outerHTML.slice(0, 80));
          resolve({ order, at, moved, timer });
        };
        look();
      }),
  ) as Promise<{ order: Part[]; at: Record<Part, number>; moved: string[]; timer: boolean }>;
