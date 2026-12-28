/** The middle of the table in positions that leave the least room. */
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';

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
        parts: all('.numbers .wind-tag, .points, .chip, .round > *, .stick, .numbers .chips').map((part) => {
          const words = document.createRange();
          const text = [...part.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
          if (part.matches('.wind-tag, .points, .chips')) words.selectNode(text!);
          return { name: `${part.className} ${part.textContent}`, ...box(part.matches('.wind-tag, .points, .chips') ? words : part) };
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
      const touching = parts.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
      expect(touching.map((b) => `${a.name} touches ${b.name}`)).toEqual([]);
    }
  });
