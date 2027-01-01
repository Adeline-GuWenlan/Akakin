/** The middle of the table in positions that leave the least room. */
import type { Page } from '@playwright/test';
import { SEATS, positionOf, type Seat } from '../../src/shared/seats';
import { WINDS, expect, test } from './fixtures';
import { POSITIONS, paint, paintedRoom, show } from './painted';
import { RESULTS, roomOf } from './screens';

/** The layers of the middle, in pixels from its edge: the frame ends at 21, the ring at 52. A corner of the frame has 46 on each side. */
const FRAME = 21, RING = 52, CORNER = 46;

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
      if (a.kind === 'panel') expect(Math.min(...Object.values(away)), `${a.name} is in the panel`).toBeGreaterThan(RING);
      if (a.kind === 'stick') {
        expect(outer, `${a.name} is in the frame`).toBeGreaterThan(0);
        expect(outer + across, `${a.name} is in the frame`).toBeLessThan(FRAME);
        expect(ends, `${a.name} is between the corners`).toBeGreaterThan(CORNER);
      }
      if (a.kind === 'number') {
        expect(outer, `${a.name} is in the ring`).toBeGreaterThan(FRAME);
        expect(outer + across, `${a.name} is in the ring`).toBeLessThan(RING);
        // The ring has slanted ends: towards the panel, and at the corners. The box of a text is higher than its digits, by a sixth on each side.
        expect(ends, `${a.name} is in the part of its player`).toBeGreaterThan(outer + (across * 5) / 6);
        expect(ends + outer + across / 6, `${a.name} is beside the corners`).toBeGreaterThan(FRAME + CORNER);
      }
      if (a.kind === 'wind') {
        // At the left hand of its player
        const corner = ({ bottom: ['left', 'bottom'], right: ['bottom', 'right'], top: ['right', 'top'], left: ['top', 'left'] } as const)[a.side as keyof typeof starts];
        for (const edge of corner) {
          expect(away[edge], `${a.name} is in its corner`).toBeGreaterThan(0);
          expect(away[edge] + (edge === 'left' || edge === 'right' ? a.right - a.left : a.bottom - a.top), `${a.name} is in its corner`).toBeLessThan(CORNER);
        }
      }
      const touching = parts.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
      expect(touching.map((b) => `${a.name} touches ${b.name}`)).toEqual([]);
    }
  });

test('the panel names the hand, and the corner of its dealer is red', async ({ page, origin }) => {
  const sides = ['bottom', 'right', 'top', 'left'];
  for (const [round, dealer, words] of [[0, 0, 'East 1'], [0, 2, 'East 3'], [1, 1, 'South 2'], [1, 3, 'South 4']] as const) {
    await paint(page, origin, { round, dealer });
    await expect(page.getByTestId('hand-name')).toHaveText(words);
    await expect(page.locator('.corner.dealer')).toHaveCount(1);
    await expect(page.locator('.corner.dealer')).toHaveClass(new RegExp(`\\b${sides[dealer]}\\b`));
    await expect(page.locator('.wind-tag.dealer')).toHaveText('東');
  }
});

/** Where the upper side of each text points on the screen, `0 -1` for one that stands upright, and where its middle is */
const turnsOf = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) =>
    all.map((element) => {
      const [head, foot] = ['0', '100%'].map((top) => {
        const mark = document.createElement('i');
        Object.assign(mark.style, { position: 'absolute', left: '0', top });
        return mark;
      }) as [HTMLElement, HTMLElement];
      const { position } = (element as HTMLElement).style;
      if (getComputedStyle(element).position === 'static') (element as HTMLElement).style.position = 'relative';
      element.append(head, foot);
      const [a, b] = [head.getBoundingClientRect(), foot.getBoundingClientRect()];
      head.remove();
      foot.remove();
      (element as HTMLElement).style.position = position;
      const { x, y, width, height } = element.getBoundingClientRect();
      const long = Math.hypot(a.x - b.x, a.y - b.y);
      return { text: element.textContent!, up: [(a.x - b.x) / long, (a.y - b.y) / long].map((n) => Math.round(n) + 0).join(' '), x: x + width / 2, y: y + height / 2 };
    }),
  );

for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const)
  test(`every wind faces its player, in the corner at their left hand, and the numbers at the top stay upright: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    // The foot of a wind points to its player.
    const UP = { bottom: '0 -1', right: '-1 0', top: '0 1', left: '1 0' }, CORNER = { bottom: [-1, 1], right: [1, 1], top: [1, -1], left: [-1, -1] };
    for (const you of SEATS) {
      const dealer = ((you + 1) % 4) as Seat;
      const room = paintedRoom({ rivers: [6, 6, 6, 6], dealer });
      await show(page, origin, { ...room, you, table: { ...room.table!, you } });
      const middle = (await page.locator('.middle').boundingBox())!;
      for (const seat of SEATS) {
        const side = positionOf(you, seat), what = `seat ${seat} from seat ${you}`;
        const [wind] = await turnsOf(page, `[data-testid="wind-${seat}"]`);
        expect(wind!.text, what).toBe(WINDS[(seat - dealer + 4) % 4]);
        expect(wind!.up, what).toBe(UP[side]);
        expect([Math.sign(wind!.x - middle.x - middle.width / 2), Math.sign(wind!.y - middle.y - middle.height / 2)], what).toEqual(CORNER[side]);
        const [points] = await turnsOf(page, `[data-testid="plate-${seat}"] .points`);
        expect(points!.up, what).toBe(side === 'top' ? '0 -1' : UP[side]);
      }
    }
    await show(page, origin, roomOf(RESULTS['a win with everything']!()));
    const winds = await turnsOf(page, '.purse .wind-tag');
    expect(winds.map(({ text }) => text).sort()).toEqual([...WINDS].sort());
    for (const { text, up } of winds) expect(up, text).toBe('0 -1');
  });

test('the corner shows the dora and the honba without other words, and a name stands alone, but all of it is read out', async ({ page, origin }) => {
  await paint(page, origin, { round: 1, honba: 2, riichi: ['riichi', 'open', null, null] });
  // What is only read out takes one pixel.
  const drawn = (selector: string) =>
    page.locator(selector).evaluateAll((all) =>
      all.flatMap((element) => {
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), words: string[] = [];
        while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest('.spoken')) words.push(walk.currentNode.textContent!);
        return words.filter((word) => word.trim());
      }),
    );
  expect((await drawn('.hand-info')).join('')).toBe('2 honba');
  expect(await drawn('.words')).toEqual(['Player 0', 'Player 1', 'Player 2', 'Player 3']);
  for (const spoken of await page.locator('.hand-info .spoken, .words .spoken').all()) expect((await spoken.boundingBox())!.width).toBeLessThanOrEqual(1);
  await expect(page.getByRole('heading', { name: '南北 round, hand 1' })).toBeAttached();
  await expect(page.getByRole('group', { name: 'Dora indicators' })).toBeVisible();
  await expect(page.getByTestId('plate-0')).toContainText('Riichi');
  await expect(page.getByTestId('plate-1')).toContainText('Open Riichi');
});

test('names, what is said about a player and the button for a new link touch nothing', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const [name, position] of Object.entries(POSITIONS)) {
    await paint(page, origin, position);
    if (position.offline) {
      await expect(page.getByRole('button', { name: 'New link for this seat' })).toHaveCount(position.offline.length);
      await expect(page.locator('.link-tag')).toHaveCount(position.renewed!.length);
    }
    const touching = await page.evaluate(() => {
      const box = (element: Element) => ({ name: `${element.className} ${element.textContent}`, box: element.getBoundingClientRect() });
      const all = (selector: string) => [...document.querySelectorAll(`:is(${selector}):not(.spoken)`)].map(box);
      const words = all('.words > *');
      const others = all('.tile, .middle, .hand-info > *, .gear, .switches button, .clock, .prompt, .actions button');
      return words.flatMap(({ name, box: a }, i) => [
        ...(a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight ? [] : [`${name} is cut off`]),
        ...[...words.slice(i + 1), ...others]
          .filter(({ box: b }) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
          .map((other) => `${name} touches ${other.name}`),
      ]);
    });
    expect(touching, name).toEqual([]);
  }
});

test('your own name stands opposite the one at the top, beside your river, and touches nothing whatever you are asked', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const position of [POSITIONS['your turn']!, POSITIONS['your own long name']!]) {
    const names = position.names ? [position.names[0]!, 'Player 1', position.names[0]!, 'Player 3'] : ['Player 0', 'Player 1', 'Player 0', 'Player 3'];
    await paint(page, origin, { ...position, riichi: [null, null, null, null], names });
    const own = page.locator('.bottom .player-name'), top = page.locator('.top .player-name');
    const [a, b, middle, river] = await Promise.all([own, top, page.locator('.middle'), page.locator('.seat-area.bottom .river')].map(async (one) => (await one.boundingBox())!));
    // As far to the left of the centre as the other one is to the right
    expect(640 - a!.x - a!.width).toBeCloseTo(b!.x - 640, 0);
    expect(a!.y).toBeGreaterThan(middle!.y + middle!.height);
    expect(a!.x + a!.width).toBeLessThan(river!.x);
    expect(a!.y + a!.height).toBeLessThan(river!.y + river!.height + 24);
    const style = (name: typeof own) => name.evaluate((one) => { const { fontSize, fontWeight, fontFamily, color } = getComputedStyle(one); return { fontSize, fontWeight, fontFamily, color }; });
    expect(await style(own)).toEqual(await style(top));
    await expect(own).toHaveCSS('text-decoration-line', 'underline');
    await expect(top).toHaveCSS('text-decoration-line', 'none');
    // The longest words that the prompt can have
    await page.getByRole('button', { name: 'Open Riichi' }).click();
    await page.locator('.own-tile').first().click();
    await expect(page.locator('.prompt')).toHaveText('Open Riichi: click again to declare');
    const words = await page.locator('.bottom .words > *:not(.spoken)').evaluateAll((all) => Math.max(...all.map((one) => one.getBoundingClientRect().bottom)));
    expect(words).toBeLessThanOrEqual((await page.locator('.prompt').boundingBox())!.y);
  }
});

test('the table brings its own fonts for the winds, for the numbers and for the sign for furiten', async ({ page, origin }) => {
  await paint(page, origin, {});
  const loaded = await page.evaluate(() => [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')));
  expect(loaded.sort()).toEqual(['Akakin Furiten', 'Akakin Text', 'Akakin Winds']);
  await expect(page.locator('.wind-tag').first()).toHaveCSS('font-family', /^"?Akakin Winds/);
  await expect(page.locator('.points').first()).toHaveCSS('font-family', /^"?Akakin Text/);
});

test('東, 南, 西 and 北 are drawn with the font of the table and not with one of the system, on the table and in a result', async ({ page, origin }) => {
  const browser = await page.context().newCDPSession(page);
  /** The fonts that the browser has really used for each of these texts */
  const fontsOf = async (selector: string) => {
    await browser.send('DOM.enable');
    await browser.send('CSS.enable');
    const { root } = await browser.send('DOM.getDocument');
    const { nodeIds } = await browser.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    const texts = await page.locator(selector).allTextContents();
    const used = await Promise.all(nodeIds.map((nodeId) => browser.send('CSS.getPlatformFontsForNode', { nodeId })));
    return Object.fromEntries(texts.map((text, i) => [text, used[i]!.fonts.map(({ familyName, isCustomFont, glyphCount }) => `${familyName} ${isCustomFont} ${glyphCount}`)]));
  };
  const own = Object.fromEntries(WINDS.map((wind) => [wind, ['Akakin Winds true 1']]));
  await paint(page, origin, {});
  expect(await fontsOf('.player .wind-tag')).toEqual(own);
  await show(page, origin, roomOf(RESULTS['a win with everything']!()));
  expect(await fontsOf('.purse .wind-tag')).toEqual(own);
  // Without any font for a character, a browser draws the empty box of the first one. So no wind may look like a character that the font lacks.
  const shapes = await page.evaluate((texts) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }), pen = canvas.getContext('2d')!;
    return texts.map((text) => {
      pen.clearRect(0, 0, 100, 100);
      pen.font = '80px "Akakin Winds"';
      pen.fillText(text, 5, 80);
      return canvas.toDataURL();
    });
  }, [...WINDS, '中']);
  expect(new Set(shapes).size).toBe(5);
});

test('東 looks as large as the other winds: its ink reaches as far, not only its longest strokes', async ({ page, origin }) => {
  await paint(page, origin, {});
  const reach = await page.evaluate(async (texts) => {
    await document.fonts.load('200px "Akakin Winds"', texts.join(''));
    const pen = Object.assign(document.createElement('canvas'), { width: 300, height: 300 }).getContext('2d', { willReadFrequently: true })!;
    return texts.map((text) => {
      pen.clearRect(0, 0, 300, 300);
      pen.font = '200px "Akakin Winds"';
      pen.fillText(text, 20, 230);
      const { data } = pen.getImageData(0, 0, 300, 300);
      // How far the ink is from its own centre on average, across and down
      let n = 0, x = 0, y = 0, xx = 0, yy = 0;
      for (let i = 0; i < 90_000; i++) {
        const ink = data[i * 4 + 3]! / 255, [a, b] = [i % 300, Math.floor(i / 300)];
        n += ink; x += ink * a; y += ink * b; xx += ink * a * a; yy += ink * b * b;
      }
      return Math.sqrt(Math.sqrt(xx / n - (x / n) ** 2) * Math.sqrt(yy / n - (y / n) ** 2));
    });
  }, [...WINDS]);
  const [east, ...others] = reach as [number, ...number[]];
  expect(east / Math.min(...others)).toBeGreaterThan(0.97);
  expect(east / Math.max(...others)).toBeLessThan(1.03);
});
