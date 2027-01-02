/** The table on a phone in landscape: sizes in real pixels, nothing covered, nothing under the notch, and hard to tap by mistake. */
import type { CDPSession, Page } from '@playwright/test';
import type { Meld } from '../../src/engine/scoring/types';
import type { Action } from '../../src/engine/types';
import type { TileId } from '../../src/engine/tiles';
import type { RoomView } from '../../src/shared/protocol';
import { expect, test } from './fixtures';
import { POSITIONS, paint, paintedRoom, show, type Painted } from './painted';

test.use({ viewport: { width: 844, height: 340 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

/** The width that a tile of the own hand, a tile of a river of up to three rows, and the digits must have at least. */
const LEAST = { common: { own: 44, river: 20, digits: 12 }, small: { own: 40, river: 18, digits: 11 } };
const WINDOWS = [[844, 390, LEAST.common], [844, 340, LEAST.common], [667, 331, LEAST.small], [915, 412, LEAST.common]] as const;
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
/** An iPhone in landscape has a notch or an island on one side, as much room on the other, and the home bar below. */
const NOTCH = { top: 0, right: 59, bottom: 21, left: 59 };

/** The first actions stay possible for the hand that the position has. */
const asks = (...actions: Action[]) => (room: RoomView): RoomView => {
  room.table!.decision = { id: 1, actions };
  room.table!.clock = { freeUntil: Date.now() + 3_600_000, deadline: Date.now() + 3_620_000, reserve: 20_000 };
  return room;
};
const own = (room: RoomView): TileId[] => [...room.table!.hand, ...(room.table!.drawn ? [room.table!.drawn] : [])];
const discards = (room: RoomView): Action[] => own(room).map((tile) => ({ type: 'discard', tile }));
const turn = (...more: Action['type'][]) => (room: RoomView): RoomView =>
  asks(
    ...discards(room),
    ...(more.includes('riichi') ? own(room).flatMap((tile): Action[] => [{ type: 'riichi', tile, open: false }, { type: 'riichi', tile, open: true }]) : []),
    ...(more.includes('ankan') ? [{ type: 'ankan', tiles: own(room).slice(0, 4) } as Action] : []),
    ...more.filter((type) => type !== 'riichi' && type !== 'ankan').map((type) => ({ type }) as Action),
  )(room);
const CHI: Action[] = [['4pa', '5pa'], ['4pa', '5pr'], ['4pa', '5pg'], ['5pa', '7pa'], ['5pr', '7pa'], ['5pg', '7pa']].map((tiles) => ({ type: 'chi', tiles: tiles as TileId[] }));
const PON: Action = { type: 'pon', tiles: ['6pa', '6pb'] as TileId[] };
const KAN: Action = { type: 'kan', tiles: ['6pa', '6pb', '6pc'] as TileId[] };

const calls = (room: RoomView): RoomView => {
  const table = room.table!;
  const from = (at: number): Meld => {
    const tiles = table.hand.slice(at, at + 3);
    return { type: at === 0 ? 'chi' : 'pon', tiles, called: tiles[1]!, from: at === 0 ? 3 : at === 3 ? 2 : 1 };
  };
  table.players[0]!.melds = [0, 3, 6].map(from);
  table.hand = table.hand.slice(9);
  return turn()(room);
};

const ORDINARY: Painted = { ...POSITIONS['ordinary']!, active: 0 };
const CALLED: Painted = { ...ORDINARY, active: 1 };
const FULL: Record<string, () => RoomView> = {
  ...Object.fromEntries(Object.entries(POSITIONS).map(([name, position]) => [name, () => paintedRoom(position)])),
  'fourteen tiles': () => turn()(paintedRoom(ORDINARY)),
  'three calls': () => calls(paintedRoom(ORDINARY)),
  'every button of a turn': () => turn('tsumo', 'riichi', 'ankan')(paintedRoom(ORDINARY)),
  'every button of a first turn': () => turn('tsumo', 'riichi', 'nine-terminals')(paintedRoom({ active: 0 })),
  'every call': () => asks({ type: 'ron' }, CHI[0]!, PON, KAN, { type: 'pass' })(paintedRoom(CALLED)),
  'a call next to many melds': () => asks(CHI[0]!, PON, { type: 'pass' })(paintedRoom({ ...CALLED, kans: [0, 2, 1, 2], rivers: [18, 18, 18, 18] })),
};

/** What has a place of its own. Parts of one group may touch each other, but a name, a button or a switch touches nothing. */
const GROUPS: [string, string][] = [
  ['hand', '.own-tile .tile'], ['own melds', '.own-melds .tile'], ['middle', '.middle'], ['dora', '.hand-info .tile'], ['honba', '.honba'], ['gear', '.gear'],
  ['clock', '.clock'], ['prompt', '.prompt'], ['chooser', '.chooser'], ['words', '.words > *:not(.spoken)'], ['button', '.actions button'], ['switch', '.switches button'],
  ...['left', 'top', 'right', 'bottom'].flatMap((side): [string, string][] => [
    [`river ${side}`, `.seat-area.${side} .river .tile`],
    [`backs ${side}`, `.seat-area.${side} .row-of-backs .tile`],
    [`laid ${side}`, `.seat-area.${side} :is(.laid, .melds) .tile`],
  ]),
];

const collisions = (page: Page, insets: typeof NONE) =>
  page.evaluate(
    ([groups, insets]) => {
      const all = groups.flatMap(([group, selector]) => [...document.querySelectorAll(selector)].map((element) => ({ group, name: `${group} ${element.textContent}`, box: element.getBoundingClientRect() })));
      // A share of a pixel is not to be seen.
      const less = 0.3;
      return all.flatMap(({ group, name, box: a }, i) => [
        ...(a.left >= insets.left - less && a.top >= insets.top - less && a.right <= innerWidth - insets.right + less && a.bottom <= innerHeight - insets.bottom + less ? [] : [`${name} is cut off`]),
        ...all
          .slice(i + 1)
          .filter((other) => other.group !== group || ['words', 'button', 'switch'].includes(group))
          .filter(({ box: b }) => a.left < b.right - less && b.left < a.right - less && a.top < b.bottom - less && b.top < a.bottom - less)
          .map((other) => `${name} covers ${other.name}`),
      ]);
    },
    [GROUPS, insets] as const,
  );

/** Text that does not fit into its own box. Only names may be cut short. */
const cutText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.words > *:not(.spoken, h3), .switches button, .prompt, .clock, .honba')]
      .filter((element) => element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)
      .map((element) => element.textContent),
  );

const still = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect!.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)));

async function setInsets(page: Page, insets: typeof NONE): Promise<CDPSession> {
  const browser = await page.context().newCDPSession(page);
  await browser.send('Emulation.setSafeAreaInsetsOverride', { insets });
  return browser;
}

for (const [width, height, least] of WINDOWS)
  test(`everything is large enough and covers nothing: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    for (const [name, room] of Object.entries(FULL)) {
      await show(page, origin, room());
      await still(page);
      const sizes = await page.evaluate(() => {
        const widths = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map((tile) => tile.getBoundingClientRect().width);
        const digits = [...document.querySelectorAll('.points, .chips')].map((text) => parseFloat(getComputedStyle(text).fontSize));
        const short = [...document.querySelectorAll('.river')].filter((river) => river.children.length <= 3);
        const drawn = document.querySelector('.stage')!.getBoundingClientRect().width / document.querySelector<HTMLElement>('.stage')!.offsetWidth;
        return {
          scale: drawn,
          rows: Math.max(0, ...[...document.querySelectorAll('.river-row')].map((row) => row.children.length)),
          own: Math.min(...widths('.own-tile .tile')),
          river: Math.min(Infinity, ...short.flatMap((river) => [...river.querySelectorAll('.tile:not(.sideways)')].map((tile) => { const box = tile.getBoundingClientRect(); return Math.min(box.width, box.height); }))),
          digits: Math.min(...digits),
          laid: Math.min(Infinity, ...[...document.querySelectorAll('.strip :is(.laid, .melds) .tile')].map((tile) => { const box = tile.getBoundingClientRect(); return Math.min(box.width, box.height); })),
          dora: Math.min(...widths('.hand-info .tile')),
        };
      });
      expect(sizes.scale, name).toBeCloseTo(1, 5);
      expect(sizes.rows, name).toBeLessThanOrEqual(6);
      expect(sizes.own, `${name}: own tiles`).toBeGreaterThanOrEqual(least.own - 0.01);
      expect(sizes.river, `${name}: rivers`).toBeGreaterThanOrEqual(least.river - 0.01);
      expect(sizes.digits, `${name}: digits`).toBeGreaterThanOrEqual(least.digits);
      expect(sizes.dora, `${name}: dora`).toBeGreaterThanOrEqual(18);
      // Nobody has more than one player with four kans at the table, and only those get smaller. Added ones are higher, and on a small phone
      // they leave the clock its room.
      const smaller = name.endsWith('kans at the top') || (name === 'four added kans on the left' && width < 700);
      expect(sizes.laid, `${name}: melds and shown tiles`).toBeGreaterThanOrEqual(smaller ? 12 : 16);
      expect(await collisions(page, NONE), name).toEqual([]);
      expect(await cutText(page), name).toEqual([]);
    }
  });

for (const [width, height] of WINDOWS)
  test(`nothing is under a notch or a home bar, and the felt fills the screen: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    await setInsets(page, NOTCH);
    for (const [name, room] of Object.entries(FULL)) {
      await show(page, origin, room());
      await still(page);
      expect(await page.locator('.viewport').boundingBox(), name).toEqual({ x: 0, y: 0, width, height });
      expect(await collisions(page, NOTCH), name).toEqual([]);
    }
  });

const place = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return { x, y, width, height }; }));

test('buttons, switches and chooser keep away from the hand and are high enough for a finger', async ({ page, origin }) => {
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    for (const name of ['every button of a turn', 'every button of a first turn', 'every call'] as const) {
      await show(page, origin, FULL[name]!());
      await still(page);
      const hand = Math.min(...(await place(page, '.own-tile .tile')).map(({ y }) => y));
      const boxes = [...(await place(page, '.actions button')), ...(await place(page, '.switches button'))];
      for (const box of boxes) {
        expect(box.height, name).toBeGreaterThanOrEqual(39.99);
        expect(hand - box.y - box.height, name).toBeGreaterThanOrEqual(11.99);
      }
    }
    await show(page, origin, asks(...CHI, PON, { type: 'pass' })(paintedRoom(CALLED)));
    await page.getByRole('button', { name: 'Chi' }).tap();
    await still(page);
    await expect(page.locator('.variant')).toHaveCount(6);
    const hand = Math.min(...(await place(page, '.own-tile .tile')).map(({ y }) => y));
    const [chooser] = await place(page, '.chooser');
    expect(hand - chooser!.y - chooser!.height).toBeGreaterThanOrEqual(12);
    for (const box of await place(page, '.variant')) {
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.y).toBeGreaterThanOrEqual(chooser!.y);
      expect(box.y + box.height).toBeLessThanOrEqual(chooser!.y + chooser!.height);
    }
    expect(await collisions(page, NONE), `${width}×${height}: chooser`).toEqual([]);
  }
});

test('the buttons keep their order, from the left to the right and row by row', async ({ page, origin }) => {
  const names = () => page.locator('.actions button').evaluateAll((all) =>
    all.map((one) => ({ name: one.querySelector('img')!.alt, box: one.getBoundingClientRect() })).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x).map(({ name }) => name));
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    await show(page, origin, FULL['every call']!());
    await still(page);
    expect(await names()).toEqual(['Ron', 'Chi', 'Pon', 'Kan', 'Pass']);
    await show(page, origin, FULL['every button of a turn']!());
    await still(page);
    expect(await names()).toEqual(['Tsumo', 'Riichi', 'Open Riichi', 'Kan']);
    const switches = await page.locator('.switches button').evaluateAll((all) => all.toSorted((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((one) => one.textContent));
    expect(switches).toEqual(['Auto sort', 'Auto win', 'No open calls', 'Auto discard']);
  }
});

for (const [width, height] of [[390, 844], [375, 667]] as const)
  test(`a phone held upright shows the same table, smaller: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    for (const [name, room] of Object.entries(FULL)) {
      await show(page, origin, room());
      await still(page);
      const [stage] = await place(page, '.stage');
      expect(stage!.width, name).toBeCloseTo(width, 0);
      expect(stage!.width, name).toBeGreaterThan(stage!.height);
      expect(await collisions(page, NONE), name).toEqual([]);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight])).toEqual([true, true]);
    }
    await expect(page.locator('body')).not.toContainText(/turn|rotate/i);
  });

test('turning the phone keeps the selected tile and the open choice', async ({ page, origin }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const turned = async (look: () => Promise<void>) => {
    for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      await expect.poll(async () => Math.round((await place(page, '.stage'))[0]!.width)).toBe(size.width);
      await look();
    }
  };
  await show(page, origin, FULL['every button of a turn']!());
  await page.getByRole('button', { name: 'Riichi', exact: true }).tap();
  await page.locator('.own-tile').nth(4).tap();
  await turned(async () => {
    await expect(page.locator('.own-tile').nth(4)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.prompt')).toHaveText('Riichi: click again to declare');
  });
  await show(page, origin, asks(...CHI, { type: 'pass' })(paintedRoom(CALLED)));
  await page.getByRole('button', { name: 'Chi' }).tap();
  await turned(() => expect(page.locator('.variant')).toHaveCount(6));
});

// --- Fingers ---

const middleOf = async (page: Page, selector: string, n = 0) => {
  const { x, y, width, height } = (await place(page, selector))[n]!;
  return [x + width / 2, y + height / 2] as const;
};
const selected = (page: Page) => page.locator('.own-tile[aria-pressed="true"]');

test('the first tap lifts a tile, and the second one discards it', async ({ page, origin }) => {
  const room = FULL['fourteen tiles']!();
  const { answers } = await show(page, origin, room);
  const [x, y] = await middleOf(page, '.own-tile', 5);
  await page.touchscreen.tap(x, y);
  await expect(selected(page)).toHaveCount(1);
  const [low, lifted] = [await place(page, '.own-tile'), await place(page, '.own-tile .tile')];
  await expect.poll(async () => (await place(page, '.own-tile .tile'))[5]!.y).toBeLessThan(low[5]!.y - 5);
  expect(lifted[4]!.y).toBeCloseTo(low[4]!.y, 0);
  expect(answers).toEqual([]);
  // Two quick taps are another matter (zoom.spec.ts).
  await page.waitForTimeout(300);
  await page.touchscreen.tap(x, y);
  await expect.poll(() => answers).toEqual([{ type: 'discard', tile: room.table!.hand[5] }]);
});

test('another tile takes the place of the lifted one, and a tap on the felt puts it down', async ({ page, origin }) => {
  const { answers } = await show(page, origin, FULL['every button of a turn']!());
  await page.locator('.own-tile').nth(2).tap();
  await page.locator('.own-tile').nth(3).tap();
  await expect(page.locator('.own-tile').nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(selected(page)).toHaveCount(1);
  // The felt right of the river
  await page.touchscreen.tap(700, 90);
  await expect(selected(page)).toHaveCount(0);
  // A riichi that has begun goes on.
  await page.getByRole('button', { name: 'Riichi', exact: true }).tap();
  await page.locator('.own-tile').nth(3).tap();
  await page.touchscreen.tap(700, 90);
  await expect(selected(page)).toHaveCount(0);
  await expect(page.locator('.prompt')).toHaveText('Riichi: choose a discard');
  expect(answers).toEqual([]);
});

test('every spot of the hand belongs to one tile, down to the edge of the screen', async ({ page, origin }) => {
  for (const [insets, [width, height]] of [[NONE, [844, 340]], [NOTCH, [844, 390]], [NONE, [667, 331]]] as const) {
    await page.setViewportSize({ width, height });
    const browser = await setInsets(page, insets);
    await show(page, origin, FULL['fourteen tiles']!());
    const tiles = await place(page, '.own-tile .tile');
    expect(tiles).toHaveLength(14);
    const at = (x: number, y: number) => page.evaluate(([x, y]) => [...document.querySelectorAll('.own-tile')].indexOf(document.elementFromPoint(x, y)?.closest('.own-tile') as Element), [x, y] as const);
    for (const y of [tiles[0]!.y + 1, tiles[0]!.y + 30, tiles[0]!.y + tiles[0]!.height + 2, height - 1]) {
      for (const [i, tile] of tiles.entries()) {
        const next = tiles[i + 1];
        const border = next ? (tile.x + tile.width + next.x) / 2 : tile.x + tile.width;
        expect(await at(tile.x + 1.1, y), `left edge of tile ${i}`).toBe(i);
        expect(await at(border - 1.1, y), `right edge of tile ${i}`).toBe(i);
        if (next) expect(await at(border + 1.1, y), `beyond tile ${i}`).toBe(i + 1);
      }
    }
    await browser.detach();
  }
});

test('a tap between two tiles, and one at the lower edge, reach exactly one tile', async ({ page, origin }) => {
  await show(page, origin, FULL['fourteen tiles']!());
  const tiles = await place(page, '.own-tile .tile');
  const gap = (tiles[12]!.x + tiles[12]!.width + tiles[13]!.x) / 2;
  for (const [x, y, tile] of [[gap - 2, tiles[0]!.y + 20, 12], [gap + 2, tiles[0]!.y + 20, 13], [tiles[7]!.x + 1, 339, 7]] as const) {
    await page.touchscreen.tap(x, y);
    await expect(page.locator('.own-tile').nth(tile)).toHaveAttribute('aria-pressed', 'true');
    await expect(selected(page)).toHaveCount(1);
  }
});

const touch = (browser: CDPSession, type: 'touchStart' | 'touchEnd', x: number, y: number) =>
  browser.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x, y }] : [] });

test('a tap that began before the decision changed does nothing', async ({ page, origin }) => {
  const browser = await page.context().newCDPSession(page);
  const quiet = () => paintedRoom(CALLED);
  const offered = (id: number) => {
    const room = asks(PON, { type: 'pass' })(quiet());
    room.table!.decision!.id = id;
    return room;
  };
  const { next, answers } = await show(page, origin, offered(1));
  await still(page);
  const [x, y] = await middleOf(page, '.actions button', 0);

  // Pon appears under a finger that is already down.
  next(quiet());
  await expect(page.locator('.actions button')).toHaveCount(0);
  await touch(browser, 'touchStart', x, y);
  next(offered(2));
  await expect(page.locator('.actions button')).toHaveCount(2);
  await touch(browser, 'touchEnd', x, y);
  await page.waitForTimeout(200);
  expect(answers).toEqual([]);

  // The same button for another decision is another button.
  await touch(browser, 'touchStart', x, y);
  next(offered(3));
  await page.waitForTimeout(100);
  await touch(browser, 'touchEnd', x, y);
  await page.waitForTimeout(200);
  expect(answers).toEqual([]);

  // A tap that began after it counts.
  await page.touchscreen.tap(x, y);
  await expect.poll(() => answers).toEqual([PON]);
});

test('a lifted tile is not discarded by a tap from the turn before', async ({ page, origin }) => {
  const browser = await page.context().newCDPSession(page);
  const { next, answers } = await show(page, origin, FULL['fourteen tiles']!());
  const later = FULL['fourteen tiles']!();
  later.table!.decision!.id = 2;
  const [x, y] = await middleOf(page, '.own-tile', 5);
  await page.touchscreen.tap(x, y);
  await expect(selected(page)).toHaveCount(1);
  await touch(browser, 'touchStart', x, y);
  next(later);
  await expect(selected(page)).toHaveCount(0);
  await touch(browser, 'touchEnd', x, y);
  await page.waitForTimeout(200);
  await expect(selected(page)).toHaveCount(0);
  expect(answers).toEqual([]);
});

test('a mouse and the keyboard answer as before in a small window', async ({ page, origin }) => {
  const { next, answers } = await show(page, origin, paintedRoom(CALLED));
  const room = asks(PON, { type: 'pass' })(paintedRoom(CALLED));
  next(room);
  await still(page);
  await page.getByRole('button', { name: 'Pass' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => answers).toEqual([{ type: 'pass' }]);
  const again = await show(page, origin, room);
  const [x, y] = await middleOf(page, '.actions button', 0);
  const other = asks(PON, { type: 'pass' })(paintedRoom(CALLED));
  other.table!.decision!.id = 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  again.next(other);
  await page.waitForTimeout(100);
  await page.mouse.up();
  await expect.poll(() => again.answers).toEqual([PON]);
});

test('the browser does nothing of its own on the table: no zoom, no selection, no menu, no scrolling', async ({ page, origin }) => {
  await show(page, origin, FULL['fourteen tiles']!());
  const browser = await page.context().newCDPSession(page);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);
  for (const selector of ['.viewport', '.own-tile']) await expect(page.locator(selector).first()).toHaveCSS('touch-action', 'none');
  await expect(page.locator('.viewport')).toHaveCSS('user-select', 'none');
  await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'none');
  // Two quick taps on the felt
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(700, 90);
  // Pull down, as to load the page again
  await browser.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 700, y: 60 }] });
  for (let y = 80; y <= 280; y += 40) await browser.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 700, y }] });
  await browser.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // A long press on a tile and on a name
  await page.evaluate(() => addEventListener('contextmenu', (event) => ((window as { menu?: boolean }).menu = !event.defaultPrevented)));
  for (const selector of ['.river .tile', '.player-name']) {
    const [x, y] = await middleOf(page, selector);
    await touch(browser, 'touchStart', x, y);
    await page.waitForTimeout(900);
    await touch(browser, 'touchEnd', x, y);
  }
  expect(await page.evaluate(() => [visualViewport!.scale, scrollY, getSelection()!.toString(), (window as { menu?: boolean }).menu ?? false])).toEqual([1, 0, '', false]);
});

test('no tile stays lifted after a tap, and the light follows the last tapped tile', async ({ page, origin }) => {
  await show(page, origin, FULL['fourteen tiles']!());
  const lit = () => page.locator('.tile.alike').evaluateAll((all) => [...new Set(all.map((tile) => tile.getAttribute('data-face')))]);
  const face = (selector: string, n: number) => page.locator(selector).nth(n).getAttribute('data-face');
  await page.locator('.own-tile').nth(5).tap();
  await expect.poll(lit).toEqual([await face('.own-tile .tile', 5)]);
  await page.waitForTimeout(200);
  expect(await lit()).toEqual([await face('.own-tile .tile', 5)]);
  const [x, y] = await middleOf(page, '.seat-area.right .river .tile', 1);
  await page.touchscreen.tap(x, y);
  await expect.poll(lit).toEqual([await face('.seat-area.right .river .tile', 1)]);
  // Looking at a tile on the table does not put yours down. The felt does both.
  await expect(selected(page)).toHaveCount(1);
  await page.touchscreen.tap(700, 90);
  await expect.poll(lit).toEqual([]);
  const tiles = await place(page, '.own-tile .tile');
  await expect.poll(async () => new Set((await place(page, '.own-tile .tile')).map(({ y }) => Math.round(y))).size).toBe(1);
  expect(tiles).toHaveLength(14);
});

test('nothing moves under the finger when the bars of the browser come and go', async ({ page, origin }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await show(page, origin, FULL['every button of a turn']!());
  await still(page);
  // The bars are at the top, so what counts is the distance from the lower edge.
  const places = async (height: number) => (await place(page, '.own-tile, .actions button, .switches button')).map(({ x, y, width, height: high }) => [x, height - y, width, high].map((n) => Math.round(n * 10) / 10));
  const before = await places(390);
  for (const height of [340, 390]) {
    await page.setViewportSize({ width: 844, height });
    await expect.poll(async () => (await place(page, '.stage'))[0]!.height).toBe(height);
    await expect.poll(() => places(height)).toEqual(before);
  }
});

test('every number stays in its own part of the middle, also when it is long and its player has the turn', async ({ page, origin }) => {
  for (const [width, height] of [[844, 340], [844, 390], [667, 331], [915, 412]] as const) {
    await page.setViewportSize({ width, height });
    for (const [points, chips] of [[25_000, 20], [123_400, 88], [-101_300, -41]] as const)
      for (const active of [0, 1, 2, 3] as const) {
        const four = <T>(value: T) => [value, value, value, value];
        await paint(page, origin, { points: four(points), chips: four(chips), riichi: four('riichi'), active, dealer: active, round: 1, remaining: 69 });
        await page.evaluate(() => document.fonts.load('16px "Akakin Text"'));
        const wrong = await page.evaluate(() => {
          const lit = document.querySelector<SVGPathElement>('.lit')!;
          const toShape = lit.getScreenCTM()!.inverse();
          const side = ['bottom', 'right', 'top', 'left'].find((name) => lit.classList.contains(name))!;
          const parts = [...document.querySelectorAll('.points, .chips, .hand-name, .remaining strong, .player .wind-tag, .slot')].map((element) => {
            const range = document.createRange();
            const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
            if (text) range.selectNode(text);
            const box = (text ? range : element).getBoundingClientRect();
            const turned = element.closest('.left, .right') !== null;
            // The box of a text is higher than its letters, by a sixth on each side.
            const [dx, dy] = !text ? [0, 0] : turned ? [box.width / 6, 0] : [0, box.height / 6];
            const own = element.closest(`.numbers.${side}`) !== null;
            return { name: `${element.className} ${element.textContent}`, own, text: text !== undefined, left: box.left + dx, right: box.right - dx, top: box.top + dy, bottom: box.bottom - dy };
          });
          const middle = document.querySelector('.middle')!.getBoundingClientRect();
          const inGold = (x: number, y: number) => lit.isPointInFill(new DOMPoint(x, y).matrixTransform(toShape));
          return parts.flatMap((a, i) => [
            ...(a.left >= middle.left && a.right <= middle.right && a.top >= middle.top && a.bottom <= middle.bottom ? [] : [`${a.name} leaves the middle`]),
            ...parts.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).map((b) => `${a.name} touches ${b.name}`),
            ...(a.text && [[a.left, a.top], [a.right, a.top], [a.left, a.bottom], [a.right, a.bottom]].some(([x, y]) => inGold(x!, y!) !== a.own)
              ? [`${a.name} is ${a.own ? 'not inside' : 'on'} the gold part (${side})`]
              : []),
          ]);
        });
        expect.soft(wrong, `${width}×${height}, ${points}`).toEqual([]);
      }
  }
});

// --- What is not always there ---

test('the settings take a finger, fit the screen, and every choice works by touch', async ({ page, origin }) => {
  for (const [[width, height], insets] of [[[844, 390], NOTCH], [[844, 340], NONE], [[667, 331], NONE], [[915, 412], NONE]] as const) {
    await page.setViewportSize({ width, height });
    const browser = await setInsets(page, insets);
    await paint(page, origin, POSITIONS['your turn']!);
    const gear = page.getByRole('button', { name: 'Table settings' });
    const box = (await gear.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(40);
    await expect(gear).toHaveCSS('opacity', '0.25');
    await gear.tap();
    const settings = page.getByRole('region', { name: 'Table settings' });
    const panel = (await settings.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(insets.left);
    expect(panel.y).toBeGreaterThanOrEqual(insets.top);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width - insets.right);
    expect(panel.y + panel.height).toBeLessThanOrEqual(height - insets.bottom);
    expect(await settings.evaluate((one) => one.scrollHeight <= one.clientHeight), 'all choices are in sight').toBe(true);
    for (const name of ['Dragonflies', 'Basket weave', 'Pine bough', 'Full pattern', 'Plain', 'Fading', 'Night sea', 'Ink', 'Grey blue', 'On', 'Off']) {
      const choice = settings.locator('label').filter({ has: page.getByRole('radio', { name, exact: true }) });
      const area = (await choice.boundingBox())!;
      expect(Math.min(area.width, area.height), name).toBeGreaterThanOrEqual(40);
      await choice.tap();
      await expect(settings.getByRole('radio', { name, exact: true })).toBeChecked();
    }
    await page.touchscreen.tap(insets.left + 20, 200);
    await expect(settings).toBeHidden();
    await expect(gear).toHaveCSS('opacity', '0.25');
    await browser.detach();
  }
});

test('messages, calls and the panel for a new link fit into the window', async ({ page, origin }) => {
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    await setInsets(page, NOTCH);
    const room = paintedRoom({ ...POSITIONS['ordinary']!, offline: [1], names: ['Player 0', 'WWWWWWWWWWWWWWWWWWWW', 'Player 2', 'Player 3'] });
    const { say, next } = await show(page, origin, room);
    room.table!.events = { no: 2, list: [0, 1, 2, 3].map((seat) => ({ type: 'riichi', seat, open: true })) as NonNullable<RoomView['table']>['events']['list'] };
    next(room);
    await expect(page.locator('.banner')).toHaveCount(4);
    say({ v: 1, type: 'rejected', code: 'too_late', message: 'Too late: your time was up, so Prismatic 5 pin was discarded for you.' });
    await expect(page.getByRole('alert')).toBeVisible();
    say({ v: 1, type: 'seat_link', seat: 1, secret: 'x'.repeat(43), local: false });
    say({ v: 1, type: 'public_address', origin: 'https://a-long-name-of-a-tunnel.trycloudflare.com' });
    const panel = page.getByRole('region', { name: 'New link for a seat' });
    await expect(panel.getByRole('button', { name: 'Copy link' })).toBeVisible();
    for (const selector of ['.banner', '.messages p', '.seat-link', '.seat-link button', '.seat-link input'])
      for (const { x, y, width: w, height: h } of await place(page, selector)) {
        expect(x, selector).toBeGreaterThanOrEqual(NOTCH.left);
        expect(y, selector).toBeGreaterThanOrEqual(0);
        expect(x + w, selector).toBeLessThanOrEqual(width - NOTCH.right);
        expect(y + h, selector).toBeLessThanOrEqual(height - NOTCH.bottom);
      }
    await panel.getByRole('button', { name: 'Close' }).tap();
    await expect(panel).toHaveCount(0);
  }
});

for (const pattern of ['pine-bough', 'inden', 'kumiko'])
  test(`the words in the middle are clear on every ground: ${pattern}`, async ({ page, origin }) => {
    test.setTimeout(60_000);
    let least = Infinity;
    for (const blue of ['kachi', 'sea', 'ink'])
      for (const centre of ['fade', 'open', 'plain']) {
        await page.goto(origin);
        await page.evaluate((look) => localStorage.setItem('akakin:look', look), JSON.stringify({ pattern, blue, centre, shiny: 'off' }));
        await paint(page, origin, { ...POSITIONS['large numbers']!, riichi: [null, null, null, null] });
        const words = await page.evaluate(() =>
          [...document.querySelectorAll('.points, .chips, .hand-name, .remaining strong, .player .wind-tag')].map((element) => {
            const drawing = element.querySelector('path');
            if (drawing) {
              const { x, y, width, height } = drawing.getBoundingClientRect();
              return { name: element.textContent!, color: getComputedStyle(drawing).fill, box: [x, y, width, height] };
            }
            const text = document.createRange();
            text.selectNode([...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())!);
            const { x, y, width, height } = text.getBoundingClientRect();
            // The box of a text is higher than its letters, by a sixth on each side.
            const turned = element.closest('.left, .right') !== null;
            const [dx, dy] = turned ? [width / 6, 0] : [0, height / 6];
            return { name: element.textContent!, color: getComputedStyle(element).color, box: [x + dx, y + dy, width - 2 * dx, height - 2 * dy] };
          }),
        );
        // The page allows no style of others, but it may make its own.
        const wear = (rules: string) =>
          page.evaluate((rules) => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(rules);
            document.adoptedStyleSheets = [sheet];
          }, rules);
        const picture = async () => (await page.screenshot({ animations: 'disabled' })).toString('base64');
        const text = '.middle *, .numbers *, .wind-tag';
        await wear(`${text} { text-shadow: none !important; } .chip { visibility: hidden; }`);
        const written = await picture();
        await wear(`${text} { color: #0000 !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; } .chip { visibility: hidden; }`);
        const ground = await picture();
        const worst = await page.evaluate(
          async ([pictures, words]) => {
            const [written, ground] = await Promise.all(
              pictures.map(async (picture) => {
                const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))]));
                const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
                canvas.drawImage(image, 0, 0);
                return canvas;
              }),
            );
            const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
              const c = rgb[i]! / 255;
              return sum + share * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
            }, 0);
            const scale = ground!.canvas.width / innerWidth;
            return words.map(({ name, color, box }) => {
              const own = light(color.match(/[\d.]+/g)!.map(Number));
              const [x, y, w, h] = box.map((n) => Math.round(n * scale)) as [number, number, number, number];
              const [ink, behind] = [written!, ground!].map((canvas) => canvas.getImageData(x, y, w, h).data) as [Uint8ClampedArray, Uint8ClampedArray];
              const at = (px: number, py: number) => (py * w + px) * 4;
              let least = Infinity, inked = 0;
              for (let py = 0; py < h; py++)
                for (let px = 0; px < w; px++) {
                  const i = at(px, py);
                  if (Math.abs(ink[i]! - behind[i]!) < 24) continue;
                  inked += 1;
                  // Behind a stroke and one pixel of the screen around it
                  for (let qy = Math.max(0, py - 2); qy <= Math.min(h - 1, py + 2); qy++)
                    for (let qx = Math.max(0, px - 2); qx <= Math.min(w - 1, px + 2); qx++) {
                      const other = light(behind.subarray(at(qx, qy), at(qx, qy) + 3));
                      least = Math.min(least, (Math.max(own, other) + 0.05) / (Math.min(own, other) + 0.05));
                    }
                }
              return { name, inked, contrast: Math.round(least * 100) / 100 };
            });
          },
          [[written, ground], words] as const,
        );
        expect(words).toHaveLength(14);
        expect(worst.every(({ inked }) => inked > 10), 'the words were found').toBe(true);
        least = Math.min(least, ...worst.map(({ contrast }) => contrast));
        expect(worst.filter(({ contrast }) => contrast < 4.5), `${blue}, ${centre}`).toEqual([]);
      }
    test.info().annotations.push({ type: 'least contrast', description: String(least) });
  });
