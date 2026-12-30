/** The middle of the table in positions that leave the least room. */
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';

/** In pixels from the edge of the middle: the slots are in the first 21, and the sides end at 52. The sides meet at an angle in the corners. A slot begins 56 from the corner. */
const FRAME = 21, SIDE = 52, SLOT = 56;

for (const [name, position] of Object.entries(POSITIONS))
  test(`the middle is a square, and everything in it has its own place: ${name}`, async ({ page, origin }) => {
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
        parts: all('.wind-tag, .points, .chip, .numbers .chips, .hand-name, .remaining strong, .stick').map((part) => {
          const words = document.createRange();
          const text = [...part.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
          if (text) words.selectNode(text);
          const kind = part.matches('.wind-tag') ? 'wind' : part.matches('.stick') ? 'stick' : part.closest('.numbers') ? 'number' : 'panel';
          const side = ['bottom', 'right', 'top', 'left'].find((s) => part.closest('.numbers, .wind-tag, .slot')?.classList.contains(s));
          return { name: `${part.getAttribute('class')} ${part.textContent}`, kind, side, ...box(text ? words : part) };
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
      // How far each edge of the part is from the same edge of the middle
      const away = { left: a.left - middle.left, top: a.top - middle.top, right: middle.right - a.right, bottom: middle.bottom - a.bottom };
      const across = a.side === 'left' || a.side === 'right' ? a.right - a.left : a.bottom - a.top;
      const ends = a.side === 'left' || a.side === 'right' ? Math.min(away.top, away.bottom) : Math.min(away.left, away.right);
      const outer = a.side ? away[a.side as keyof typeof away] : 0;
      if (a.kind === 'panel') expect(Math.min(...Object.values(away)), `${a.name} is in the centre`).toBeGreaterThan(SIDE);
      if (a.kind === 'stick') {
        expect(outer, `${a.name} is in the frame`).toBeGreaterThan(0);
        expect(outer + across, `${a.name} is in the frame`).toBeLessThan(FRAME);
        expect(ends, `${a.name} is between the winds`).toBeGreaterThan(SLOT);
      }
      if (a.kind === 'number') {
        expect(outer, `${a.name} is beside the slot`).toBeGreaterThan(FRAME);
        expect(outer + across, `${a.name} is in its side`).toBeLessThan(SIDE);
        // The box of a text is higher than its digits, by a sixth on each side.
        expect(ends, `${a.name} is in the part of its player`).toBeGreaterThan(outer + (across * 5) / 6);
      }
      if (a.kind === 'wind') {
        // At the left hand of its player, between the end of their side and their slot
        const [near, edge] = ({ bottom: ['left', 'bottom'], right: ['bottom', 'right'], top: ['right', 'top'], left: ['top', 'left'] } as const)[a.side as keyof typeof starts];
        const [long, high] = a.side === 'left' || a.side === 'right' ? [a.bottom - a.top, a.right - a.left] : [a.right - a.left, a.bottom - a.top];
        expect(away[edge], `${a.name} is inside`).toBeGreaterThan(0);
        expect(away[near], `${a.name} is in the side of its player`).toBeGreaterThan(away[edge] + (high * 5) / 6);
        expect(away[near] + long, `${a.name} is beside the slot`).toBeLessThan(SLOT);
      }
      const touching = parts.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
      expect(touching.map((b) => `${a.name} touches ${b.name}`)).toEqual([]);
    }
  });

test('the light of a turn is a trapezoid from corner to corner, around the wind and even the longest numbers', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const active of [0, 1, 2, 3] as const) {
    await paint(page, origin, { active, points: Array(4).fill(-208_800), chips: Array(4).fill(-108) });
    await expect(page.locator('.lit')).toHaveCount(1);
    const { widths, outside, share } = await page.evaluate(() => {
      const lit = document.querySelector<SVGPathElement>('.lit')!;
      const { x, y, width, height } = lit.getBBox();
      // From the side at the centre to the side at the edge
      const widths = [0.02, 0.25, 0.5, 0.75, 0.98].map((down) => {
        let inside = 0;
        for (let at = x; at <= x + width; at += 0.25) if (lit.isPointInFill(new DOMPoint(at, y + height * down))) inside += 0.25;
        return inside;
      });
      const side = ['bottom', 'right', 'top', 'left'].find((name) => lit.classList.contains(name))!;
      const toPath = lit.getScreenCTM()!.inverse();
      const outside = [...document.querySelectorAll(`.numbers.${side} :is(.points, .chips), .wind-tag.${side}`)].flatMap((part) => {
        const words = document.createRange();
        words.selectNode([...part.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())!);
        const { left, top, right, bottom } = words.getBoundingClientRect();
        // The box of a text is higher than its digits, by a sixth on each side.
        const [dx, dy] = side === 'left' || side === 'right' ? [(right - left) / 6, 0] : [0, (bottom - top) / 6];
        const corners = [left + dx, right - dx].flatMap((px) => [top + dy, bottom - dy].map((py) => new DOMPoint(px, py).matrixTransform(toPath)));
        return corners.every((corner) => lit.isPointInFill(corner)) ? [] : [part.textContent];
      });
      return { widths, outside, share: width / document.querySelector<SVGSVGElement>('.parts')!.viewBox.baseVal.width };
    });
    for (const [i, width] of widths.entries()) if (i > 0) expect(width, `player ${active}: ${widths}`).toBeGreaterThan(widths[i - 1]!);
    expect(share).toBeGreaterThan(0.97);
    expect(outside, `player ${active}`).toEqual([]);
  }
});

test('the centre names the hand, and the wind of its dealer is on red', async ({ page, origin }) => {
  const sides = ['bottom', 'right', 'top', 'left'];
  for (const [round, dealer, words] of [[0, 0, 'East 1'], [0, 2, 'East 3'], [1, 1, 'South 2'], [1, 3, 'South 4']] as const) {
    await paint(page, origin, { round, dealer });
    await expect(page.getByTestId('hand-name')).toHaveText(words);
    await expect(page.locator('.wind-tag.dealer')).toHaveCount(1);
    await expect(page.locator('.wind-tag.dealer')).toHaveClass(new RegExp(`\\b${sides[dealer]}\\b`));
    await expect(page.locator('.wind-tag.dealer')).toHaveText('东');
    const grounds = await page.locator('.wind-tag').evaluateAll((all) => all.map((wind) => getComputedStyle(wind).backgroundColor));
    expect(grounds.map((color) => color === 'rgb(169, 50, 38)')).toEqual([0, 1, 2, 3].map((seat) => seat === dealer));
  }
});

test('the corner shows the dora and the honba without other words, and a name stands alone, but all of it is read out', async ({ page, origin }) => {
  await paint(page, origin, { round: 1, honba: 2, riichi: ['riichi', 'open', null, null] });
  // What is only read out takes one pixel.
  const drawn = (selector: string) =>
    page.locator(selector).evaluateAll((all) =>
      all.flatMap((element) => {
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), words: string[] = [];
        while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest('.unseen')) words.push(walk.currentNode.textContent!);
        return words.filter((word) => word.trim());
      }),
    );
  expect((await drawn('.hand-info')).join('')).toBe('2 honba');
  expect(await drawn('.words')).toEqual(['Player 0', 'Player 1', 'Player 2', 'Player 3']);
  for (const unseen of await page.locator('.hand-info .unseen, .words .unseen').all()) expect((await unseen.boundingBox())!.width).toBeLessThanOrEqual(1);
  await expect(page.getByRole('heading', { name: '南北 round, hand 1' })).toBeAttached();
  await expect(page.getByRole('group', { name: 'Dora indicators' })).toBeVisible();
  await expect(page.getByTestId('plate-0')).toContainText('Riichi');
  await expect(page.getByTestId('plate-1')).toContainText('Open Riichi');
});

test('the table brings its own fonts for the winds and for the numbers', async ({ page, origin }) => {
  await paint(page, origin, {});
  const loaded = await page.evaluate(() => [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')));
  expect(loaded.sort()).toEqual(['Akakin Text', 'Akakin Winds']);
  await expect(page.locator('.wind-tag').first()).toHaveCSS('font-family', /^"?Akakin Winds/);
  await expect(page.locator('.points').first()).toHaveCSS('font-family', /^"?Akakin Text/);
});
