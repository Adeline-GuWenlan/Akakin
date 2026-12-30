/** The middle of the table in positions that leave the least room. */
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';

type Box = { left: number; top: number; right: number; bottom: number };
/** Two round lamps next to each other on a slant do not touch, although the boxes around them do. */
const near = (a: Box, b: Box) =>
  Math.hypot(a.left + a.right - b.left - b.right, a.top + a.bottom - b.top - b.bottom) < a.right - a.left + b.right - b.left;

for (const [name, position] of Object.entries(POSITIONS))
  test(`the middle is a square, and nothing in it touches: ${name}`, async ({ page, origin }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await paint(page, origin, position);
    const { middle, rivers, parts } = await page.evaluate(() => {
      const box = (thing: Element | Range) => {
        const { left, top, right, bottom } = thing.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      const all = (selector: string) => [...document.querySelectorAll(selector)];
      return {
        middle: box(document.querySelector('.middle')!),
        rivers: all('.seat-area').map((area) => ({ side: area.getAttribute('data-position')!, ...box(area.querySelector('.river')!) })),
        parts: all('.numbers .wind-tag, .points, .chip, .remaining strong, .lamp, .stick, .numbers .chips').map((part) => {
          const words = document.createRange();
          const text = [...part.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
          if (part.matches('.wind-tag, .points, .chips')) words.selectNode(text!);
          return { name: `${part.getAttribute('class')} ${part.textContent}`, round: part.matches('.lamp'), side: part.closest('.numbers')?.classList.item(1), ...box(part.matches('.wind-tag, .points, .chips') ? words : part) };
        }),
      };
    });
    expect(middle.right - middle.left).toBe(middle.bottom - middle.top);
    // Every river starts at its edge, so all four are equally far from the centre. An empty one has no size.
    const starts = { bottom: ['top', 'bottom'], top: ['bottom', 'top'], left: ['right', 'left'], right: ['left', 'right'] } as const;
    for (const river of rivers) {
      const [start, edge] = starts[river.side as keyof typeof starts];
      expect(river[start], river.side).toBeCloseTo(middle[edge], 1);
    }
    for (const [i, a] of parts.entries()) {
      expect(a.left >= middle.left && a.top >= middle.top && a.right <= middle.right && a.bottom <= middle.bottom, `${a.name} is inside`).toBe(true);
      // The numbers of a player stay in their part of the frame: at each end, the way to the corner is longer than the way to the edge.
      if (a.side) {
        const upright = a.side === 'left' || a.side === 'right';
        const [from, to, start, end] = upright ? [a.top, a.bottom, middle.top, middle.bottom] : [a.left, a.right, middle.left, middle.right];
        const inmost = { bottom: middle.bottom - a.top, top: a.bottom - middle.top, left: a.right - middle.left, right: middle.right - a.left }[a.side]!;
        // The box of a text is higher than its digits, by a quarter of the line on each side.
        const deep = inmost - (upright ? a.right - a.left : a.bottom - a.top) / 4;
        expect(Math.min(from - start, end - to), `${a.name} is in the part of its player`).toBeGreaterThan(deep);
      }
      const touching = parts.slice(i + 1).filter((b) => (a.round && b.round ? near(a, b) : a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
      expect(touching.map((b) => `${a.name} touches ${b.name}`)).toEqual([]);
    }
  });

test('the corner under the dora names the two round winds', async ({ page, origin }) => {
  for (const [round, winds] of [[0, '东西'], [1, '南北']] as const) {
    await paint(page, origin, { round });
    await expect(page.locator('.round-winds').getByText(winds, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: `${winds} round, hand 1` })).toBeAttached();
  }
});

test('the table brings its own fonts for the winds and for the numbers', async ({ page, origin }) => {
  await paint(page, origin, {});
  const loaded = await page.evaluate(() => [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')));
  expect(loaded.sort()).toEqual(['Akakin Text', 'Akakin Winds']);
  await expect(page.locator('.wind-tag').first()).toHaveCSS('font-family', /^"?Akakin Winds/);
  await expect(page.locator('.points').first()).toHaveCSS('font-family', /^"?Akakin Text/);
});
