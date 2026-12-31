/** Where things stand on the result screen, and when they come. */
import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';

/** What `fits` gives if everything can be read without scrolling, and nothing lies on something else or leaves the panel. */
export const FITS = { cutOff: [], overlap: [] };

/** Who pays whom on the screen: `0>1 8000 5`, 8,000 points and 5 chips from seat 0 to seat 1. Two who pay two have `0+2>1+3 1500 each`. */
export const paymentsOn = (page: Page) =>
  page.getByTestId('payment').evaluateAll((lanes) =>
    lanes.map((lane) => {
      const { from, to } = (lane as HTMLElement).dataset;
      const chips = lane.querySelector('.chips');
      const number = (text: string) => Number(text.replace(/[^\d]/g, ''));
      const amount = lane.querySelector('.amount')!;
      return `${from!.replace(',', '+')}>${to!.replace(',', '+')} ${number(amount.querySelector('.points')!.textContent!)} ${amount.textContent!.includes('each') ? 'each' : chips ? number(chips.textContent!) : 0}`;
    }));

/** The points and chips of the players in the result, by seat: `49,000 35`. */
export const pursesOn = (page: Page) =>
  page.locator('[data-testid^="purse-"]').evaluateAll((purses) =>
    Object.fromEntries(purses.map((purse) => [(purse as HTMLElement).dataset.testid!.slice(6), `${purse.querySelector('.points')!.textContent} ${purse.querySelector('.chips')!.textContent!.replace(/ chips?$/, '')}`])));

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
      if (!node.textContent!.trim() || node.parentElement!.closest('.spoken')) continue;
      const place = node.parentElement!.closest('.purse, .lane, .notes, .lines dl')?.getBoundingClientRect();
      if (place && (box.top < place.top - 0.5 || box.bottom > place.bottom + 0.5 || box.left < place.left - 0.5 || Math.min(box.right, own.right) > place.right + 0.5)) strayed.push(`${node.textContent} is not in its place`);
      things.push({ name: node.textContent!, box: { left: box.left, right: Math.min(box.right, own.right), top: box.top, bottom: box.bottom } });
    }
    const blocks = ['header', 'header > *', '.wins', '.payments > *', '.no-payments', '.notes', 'footer > *', '.win > *', '.worth > *', '.lines > *', '.purse > *', '.shown > *', '.row-of-discards > *'].flatMap(find).map((element) => ({
      name: element.className || element.tagName,
      element,
      box: element.getBoundingClientRect(),
    }));
    const apart = (a: Element, b: Element) => !a.contains(b) && !b.contains(a);
    const panel = result.getBoundingClientRect();
    return {
      cutOff: [
        ...strayed,
        ...[result as HTMLElement, ...find('.wins, aside, .payments')].filter((part) => part.scrollHeight > part.clientHeight || part.scrollWidth > part.clientWidth).map((part) => `${part.className || part.tagName}: ${part.scrollWidth}×${part.scrollHeight} in ${part.clientWidth}×${part.clientHeight}`),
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
          // The amounts jump and the chips count on purpose, and nothing else moves.
          const moved = [...places].filter(([element, place]) => !element.closest('.amount, .purse .chips') && after.get(element) !== place).map(([element]) => element.outerHTML.slice(0, 80));
          resolve({ order, at, moved, timer });
        };
        look();
      }),
  ) as Promise<{ order: Part[]; at: Record<Part, number>; moved: string[]; timer: boolean }>;
