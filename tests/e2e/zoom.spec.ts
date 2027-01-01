/** Somebody on a phone wants to look closer (T23): that never costs the turn, and two fingers enlarge the table while they are down. */
import type { Page } from '@playwright/test';
import type { Action } from '../../src/engine/types';
import type { TileId } from '../../src/engine/tiles';
import type { ClientMessage, RoomView } from '../../src/shared/protocol';
import { JUNK, type Deal } from '../support/deal';
import { Fingers, type Point } from './fingers';
import { PLAYS, Table, start } from './moving';
import { POSITIONS, paintedRoom, show, withoutLight, type Painted } from './painted';
import { expect, test } from './rigged';
import { RESULTS, roomOf } from './screens';

const PHONES = [{ width: 844, height: 390 }, { width: 667, height: 331 }];
test.use({ viewport: PHONES[0]!, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

const ORDINARY: Painted = { ...POSITIONS['ordinary']!, active: 0 };
const asks = (id: number, actions: Action[], painted: Painted = ORDINARY): RoomView => {
  const room = paintedRoom(painted);
  room.table!.decision = { id, actions };
  room.table!.clock = { freeUntil: Date.now() + 3_600_000, deadline: Date.now() + 3_620_000, reserve: 20_000 };
  return room;
};
const own = (): TileId[] => { const { hand, drawn } = paintedRoom(ORDINARY).table!; return [...hand, drawn!]; };
const DISCARDS = own().map((tile): Action => ({ type: 'discard', tile }));
const RIICHI = own().map((tile): Action => ({ type: 'riichi', tile, open: false }));
const PASS: Action = { type: 'pass' };
const CHI: Action[] = [['4sa', '5sa'], ['5sa', '7sa'], ['7sa', '8sa'], ['4sa', '5sr'], ['5sr', '7sa']].map((tiles) => ({ type: 'chi', tiles: tiles as TileId[] }));
const PON: Action[] = [['1pa', '1pb'], ['1pa', '1pc']].map((tiles) => ({ type: 'pon', tiles: tiles as TileId[] }));
const turn = (id = 1) => asks(id, [...DISCARDS, ...RIICHI, { type: 'tsumo' }]);

const middleOf = async (page: Page, selector: string, n = 0): Promise<Point> => {
  const { x, y, width, height } = (await page.locator(selector).nth(n).boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};
const lifted = (page: Page) => page.locator('.own-tile[aria-pressed="true"]');
/** How the table lies on the screen: its scale and its edges. Fingers change nothing else. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const { left, top, right, bottom, width } = document.querySelector('.viewport')!.getBoundingClientRect();
    return { scale: width / innerWidth, covers: left <= 0.01 && top <= 0.01 && right >= innerWidth - 0.01 && bottom >= innerHeight - 0.01 };
  });
/** It is back, and nothing is left behind. */
const back = async (page: Page) => {
  await expect.poll(async () => (await seen(page)).scale).toBe(1);
  expect(await page.locator('.viewport').evaluate((table) => [(table as HTMLElement).style.transform, table.getAnimations().length])).toEqual(['', 0]);
};
/** Another way to put the fingers: the first one at `a`, the second at `b`, and both move away from each other. */
const apart = (a: Point, b: Point, by: number): [Point, Point] => {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [x, y] = [((b.x - a.x) / length) * by, ((b.y - a.y) / length) * by];
  return [{ x: a.x - x, y: a.y - y }, { x: b.x + x, y: b.y + y }];
};
const FELT = (page: Page): Point => ({ x: page.viewportSize()!.width * 0.83, y: 90 });

// --- The turn stays ---

const QUIET: Deal = { hands: [...JUNK] as Deal['hands'], draws: '9pa 9p 9s 9s' };

for (const size of PHONES)
  test(`in a real match, neither a pinch nor a double tap answers or changes the clock: ${size.width}×${size.height}`, async ({ table, context }) => {
    const sent: ClientMessage[] = [];
    context.on('page', (page) => page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => void sent.push(JSON.parse(payload.toString()) as ClientMessage))));
    const [page] = await table.open([QUIET], { realTime: true });
    await page!.setViewportSize(size);
    await page!.bringToFront();
    const clock = page!.getByRole('timer', { name: 'Time left' });
    const deadline = await clock.getAttribute('data-deadline');
    const same = async (what: string) => {
      await page!.waitForTimeout(50);
      expect(sent.filter(({ type }) => type === 'play'), what).toEqual([]);
      expect(await clock.getAttribute('data-deadline'), what).toBe(deadline);
    };
    const fingers = await Fingers.on(page!);
    const tile = await middleOf(page!, '.own-tile', 4);
    await fingers.taps(tile, 80);
    await same('a double tap');
    await expect(lifted(page!)).toHaveCount(1);
    await fingers.spread([tile, FELT(page!)], apart(tile, FELT(page!), 60));
    await same('a pinch');
    await fingers.lift(0);
    await fingers.lift(1);
    await same('after a pinch');
    await expect(lifted(page!)).toHaveCount(1);
    // The turn is still theirs, and one more tap ends it.
    await page!.waitForTimeout(300);
    await fingers.tap(tile);
    await expect.poll(() => sent.filter(({ type }) => type === 'play')).toHaveLength(1);
  });

for (const size of PHONES)
  test(`the second of two quick taps does not discard, and the next one does: ${size.width}×${size.height}`, async ({ page, origin }) => {
    await page.setViewportSize(size);
    const fingers = await Fingers.on(page);
    for (const riichi of [false, true]) {
      const wanted = riichi ? RIICHI[5]! : DISCARDS[5]!;
      for (const gap of [0, 80, 200, 290]) {
        const { answers } = await show(page, origin, turn());
        if (riichi) await page.getByRole('button', { name: 'Riichi', exact: true }).tap();
        const tile = await middleOf(page, '.own-tile', 5);
        await page.waitForTimeout(50);
        await fingers.taps(tile, gap);
        await page.waitForTimeout(50);
        expect(answers, `${gap} ms`).toEqual([]);
        await expect(lifted(page)).toHaveCount(1);
        await page.waitForTimeout(300);
        await fingers.tap(tile);
        await expect.poll(() => answers).toEqual([wanted]);
      }
      const { answers } = await show(page, origin, turn());
      if (riichi) await page.getByRole('button', { name: 'Riichi', exact: true }).tap();
      await fingers.taps(await middleOf(page, '.own-tile', 5), 310);
      await expect.poll(() => answers, '310 ms').toEqual([wanted]);
    }
  });

test('a mouse discards with two quick clicks, as before', async ({ page, origin }) => {
  const { answers } = await show(page, origin, turn());
  const { x, y } = await middleOf(page, '.own-tile', 5);
  await page.mouse.dblclick(x, y);
  await expect.poll(() => answers).toEqual([DISCARDS[5]]);
});

for (const size of PHONES)
  test(`a double tap on a button answers nothing that came with the first tap: ${size.width}×${size.height}`, async ({ page, origin }) => {
    await page.setViewportSize(size);
    const fingers = await Fingers.on(page);
    // The tiles to choose from appear where the button was, or right above it.
    for (const name of ['Chi', 'Pon']) for (const part of [0.15, 0.5, 0.85]) {
      const { answers } = await show(page, origin, asks(1, [...CHI, ...PON, { type: 'kan', tiles: ['1pa', '1pb', '1pc'] as TileId[] }, { type: 'ron' }, PASS]));
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      await fingers.taps({ x: box.x + box.width * part, y: box.y + box.height / 2 }, 80);
      await page.waitForTimeout(50);
      expect(answers, `${name} at ${part}`).toEqual([]);
      await expect(page.locator('.variant')).toHaveCount(name === 'Chi' ? 5 : 2);
    }
    // The next decision comes between the two taps.
    for (const next of [asks(2, [{ type: 'ron' }, PASS]), asks(2, [...DISCARDS, { type: 'tsumo' }])]) {
      const { answers, next: say } = await show(page, origin, asks(1, [PON[0]!, PASS]));
      const pass = await middleOf(page, '.actions button', 1);
      const at = Date.now();
      await fingers.tap(pass, at);
      await expect.poll(() => answers).toEqual([PASS]);
      say(next);
      await expect(page.getByRole('button', { name: /Ron|Tsumo/ })).toBeVisible();
      await fingers.tap(pass, at + 250);
      await page.waitForTimeout(50);
      expect(answers).toEqual([PASS]);
    }
  });

// --- Two fingers ---

for (const size of PHONES)
  test(`two fingers press nothing, wherever they are and in whatever order they come and go: ${size.width}×${size.height}`, async ({ page, origin }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    const fingers = await Fingers.on(page);
    const { answers } = await show(page, origin, turn());
    const places: [string, Point][] = [
      ['a tile', await middleOf(page, '.own-tile', 2)], ['the lifted tile', await middleOf(page, '.own-tile', 5)], ['a button', await middleOf(page, '.actions button', 0)],
      ['a switch', await middleOf(page, '.switches button', 1)], ['the felt', FELT(page)], ['the river', await middleOf(page, '.bottom .river .tile', 2)],
    ];
    const switches = () => page.locator('.switches button').evaluateAll((all) => all.map((one) => one.getAttribute('aria-checked')));
    const before = await switches();
    await fingers.tap(places[1]![1]);
    for (const [from, a] of places) for (const [to, b] of places) {
      if (from === to) continue;
      const what = `${from} and ${to}`;
      await fingers.spread([a, b], apart(a, b, 50), 2);
      expect((await seen(page)).covers, what).toBe(true);
      await fingers.lift(0);
      // One finger alone, and then another one
      await fingers.put(2, a);
      await fingers.lift(1);
      await fingers.lift(2);
    }
    // One that stays still, the second one leaves first, a third one, and one that the system cancels
    const [tile, felt, river] = [places[1]![1], places[4]![1], places[5]![1]];
    await fingers.spread([tile, felt], [tile, apart(tile, felt, 80)[1]]);
    await fingers.lift(1);
    await fingers.lift(0);
    await fingers.spread([tile, felt], apart(tile, felt, 50));
    await fingers.put(2, river);
    for (const finger of [2, 0, 1]) await fingers.lift(finger);
    await fingers.spread([tile, { x: tile.x + 4, y: tile.y + 4 }], [tile, { x: tile.x + 4, y: tile.y + 4 }]);
    await fingers.cancel();
    await back(page);
    expect(answers).toEqual([]);
    expect(await switches()).toEqual(before);
    await expect(lifted(page)).toHaveCount(1);
    await expect(page.locator('.own-tile').nth(5)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.prompt')).toHaveText('Click again to discard');
    // No lock is left: the next tap with one finger counts.
    await page.waitForTimeout(300);
    await fingers.tap(tile);
    await expect.poll(() => answers).toEqual([DISCARDS[5]]);
  });

for (const size of PHONES)
  test(`the table follows both fingers, never shows what is beyond its edge, and goes back by itself: ${size.width}×${size.height}`, async ({ page, origin }) => {
    await page.setViewportSize(size);
    await withoutLight(page);
    const fingers = await Fingers.on(page);
    await show(page, origin, turn());
    await page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished.catch(() => {}))));
    const before = await page.screenshot();

    // The same spot of the table stays under each finger, while both move to another place.
    const marks = () => Promise.all([middleOf(page, '.bottom .river .tile', 1), middleOf(page, '.bottom .river .tile', 4)]);
    const at = await marks();
    const [a, b] = [{ x: at[0].x - 40, y: at[0].y - 60 }, { x: at[1].x + 40, y: at[1].y - 60 }] as const;
    await fingers.spread(at, [a, b]);
    const { scale, covers } = await seen(page);
    expect(scale).toBeCloseTo((b.x - a.x) / (at[1].x - at[0].x), 1);
    expect(covers).toBe(true);
    for (const [i, mark] of (await marks()).entries()) {
      expect(mark.x).toBeCloseTo([a, b][i]!.x, 0);
      expect(mark.y).toBeCloseTo([a, b][i]!.y, 0);
    }
    // Three times and not more, and the edge of the table stays at the edge of the screen.
    for (const [x, y] of [[5, 5], [size.width - 5, 5], [5, size.height - 5], [size.width - 5, size.height - 5]] as const) {
      await fingers.move({ 0: { x, y }, 1: { x: size.width - x, y: size.height - y } });
      expect(await seen(page)).toEqual({ scale: expect.closeTo(3, 3), covers: true });
      await fingers.move({ 0: { x, y }, 1: { x: x > 99 ? x - 90 : x + 90, y } });
      expect((await seen(page)).covers).toBe(true);
    }
    // Together again: never smaller than it was
    await fingers.move({ 0: { x: 300, y: 150 }, 1: { x: 310, y: 150 } });
    expect(await seen(page)).toEqual({ scale: 1, covers: true });
    await fingers.move({ 0: { x: 200, y: 150 }, 1: { x: 500, y: 150 } });
    await fingers.lift(0);
    await back(page);
    await fingers.lift(1);
    expect((await page.screenshot()).equals(before), 'every pixel as before').toBe(true);
  });

test('it goes back within a moment, and at once for somebody who wants no motion', async ({ page, origin }) => {
  const fingers = await Fingers.on(page);
  await show(page, origin, turn());
  const pinch = () => fingers.spread([{ x: 300, y: 150 }, { x: 400, y: 150 }], [{ x: 200, y: 150 }, { x: 500, y: 150 }]);
  await pinch();
  await fingers.lift(0);
  expect(await page.locator('.viewport').evaluate((table) => table.getAnimations().map((one) => one.effect!.getComputedTiming().endTime))).toEqual([expect.any(Number)]);
  await back(page);
  await fingers.lift(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pinch();
  expect((await seen(page)).scale).toBeGreaterThan(2);
  await fingers.lift(0);
  expect((await seen(page)).scale).toBe(1);
  await fingers.lift(1);
  await back(page);
});

test('whatever happens below two fingers leaves no scale and no lock behind', async ({ page, origin }) => {
  const fingers = await Fingers.on(page);
  const river = async () => [await middleOf(page, '.bottom .river .tile', 1), await middleOf(page, '.bottom .river .tile', 4)] as [Point, Point];
  const free = async () => {
    await back(page);
    await fingers.tap(await middleOf(page, '.own-tile', 3));
    await expect(lifted(page)).toHaveCount(1);
  };
  const other = turn(2);
  Object.assign(other.table!, { shuffleId: 'another' });
  // The tiles below the fingers leave the page with a new deal, and with them the target of both.
  const empty = asks(3, DISCARDS, { active: 0 });
  Object.assign(empty.table!, { shuffleId: 'a third', hand: other.table!.hand, drawn: other.table!.drawn });
  for (const room of [turn(2), other, empty]) {
    const { next } = await show(page, origin, turn());
    const from = await river();
    await fingers.spread(from, apart(...from, 60));
    next(room);
    await page.waitForTimeout(50);
    await fingers.move({ 0: { x: 200, y: 200 }, 1: { x: 600, y: 200 } });
    expect((await seen(page)).scale).toBeGreaterThan(1.5);
    await fingers.lift(1);
    await fingers.lift(0);
    await free();
  }

  // A turned phone, and a page that was hidden: at once, with both fingers still down
  for (const end of [
    () => page.setViewportSize({ width: 390, height: 844 }),
    () => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange'))),
  ]) {
    await page.setViewportSize(PHONES[0]!);
    const { answers } = await show(page, origin, turn());
    const from = await river();
    await fingers.spread(from, apart(...from, 60));
    await end();
    await back(page);
    await fingers.lift(0);
    await fingers.lift(1);
    expect(answers).toEqual([]);
    await free();
  }
});

test('a result that comes below two fingers can be enlarged too, and its lists scroll with one finger', async ({ page, origin }) => {
  const fingers = await Fingers.on(page);
  const { next } = await show(page, origin, turn());
  await fingers.spread([{ x: 300, y: 150 }, { x: 400, y: 150 }], [{ x: 250, y: 150 }, { x: 450, y: 150 }]);
  next(roomOf(RESULTS['three winners']!()));
  await expect(page.getByTestId('result')).toBeVisible();
  await fingers.lift(0);
  await fingers.lift(1);
  await back(page);

  const list = page.locator('.wins');
  const scrolled = () => list.evaluate((one) => one.scrollTop);
  const { x, y, width, height } = (await list.boundingBox())!;
  const [left, right] = [{ x: x + width * 0.3, y: y + height * 0.7 }, { x: x + width * 0.6, y: y + height * 0.7 }];
  const top = await scrolled();
  // Both go up, too, as they do to scroll.
  await fingers.spread([left, right], [{ x: left.x - 60, y: left.y - 50 }, { x: right.x + 60, y: right.y - 50 }]);
  expect(await seen(page)).toEqual({ scale: expect.any(Number), covers: true });
  expect((await seen(page)).scale).toBeGreaterThan(1.5);
  expect(await scrolled()).toBe(top);
  await fingers.lift(1);
  await fingers.lift(0);
  await back(page);
  await fingers.put(0, left);
  for (let i = 1; i <= 6; i++) await fingers.move({ 0: { x: left.x, y: left.y - 15 * i } });
  await fingers.lift(0);
  await expect.poll(scrolled).toBeGreaterThan(top + 20);
  expect((await seen(page)).scale).toBe(1);
});

for (const size of PHONES)
  test(`tiles that move land on their places while the table is enlarged: ${size.width}×${size.height}`, async ({ page, origin }) => {
    await page.setViewportSize(size);
    const fingers = await Fingers.on(page);
    for (const [kind, play] of Object.entries(PLAYS)) {
      const table = await new Table(page, start(play), 0).open(origin);
      await fingers.spread([{ x: 300, y: 200 }, { x: 420, y: 200 }], [{ x: 260, y: 220 }, { x: 500, y: 180 }]);
      await table.hold();
      play.act(table.game);
      await table.send();
      await table.last();
      const copies = await page.locator('.moves > .tile').evaluateAll((all) => all.map((copy) => copy.getBoundingClientRect()).map(({ x, y, width, height }) => [x, y, width, height]));
      const places = await page.locator('.seat-area .tile, .own-melds .tile').evaluateAll((all) => all.map((tile) => tile.getBoundingClientRect()).map(({ x, y, width, height }) => [x, y, width, height]));
      expect(copies.length, kind).toBeGreaterThan(0);
      for (const copy of copies) {
        const off = Math.min(...places.map((place) => Math.max(...place.map((side, i) => Math.abs(side - copy[i]!)))));
        expect(off, `${kind}: how far a copy is from the next place, at twice the size`).toBeLessThan(1.5);
      }
      await table.hold(false);
      await table.play();
      await fingers.lift(0);
      await fingers.lift(1);
      await back(page);
      await expect(page.locator('.moves > *')).toHaveCount(0);
    }
  });

// --- The zoom of the browser ---

test('a page that the browser had zoomed can be made small again at the table, and keeps its layout', async ({ page, origin }) => {
  const browser = await page.context().newCDPSession(page);
  const fingers = await Fingers.on(page);
  await show(page, origin, turn());
  const layout = () => page.locator('.own-tile, .stage, .middle, .river .tile').evaluateAll((all) => all.map((one) => [(one as HTMLElement).offsetWidth, (one as HTMLElement).offsetHeight]));
  const before = await layout();
  const zoomed = () => page.evaluate(() => visualViewport!.scale);
  await expect(page.locator('.viewport')).toHaveCSS('touch-action', 'none');
  await browser.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  await expect(page.locator('.viewport')).toHaveCSS('touch-action', 'manipulation');
  expect(await layout()).toEqual(before);
  // The fingers belong to the browser now.
  await fingers.spread([{ x: 200, y: 150 }, { x: 620, y: 150 }], [{ x: 380, y: 150 }, { x: 440, y: 150 }], 10);
  await fingers.lift(0);
  await fingers.lift(1);
  await expect.poll(zoomed).toBe(1);
  await expect(page.locator('.viewport')).toHaveCSS('touch-action', 'none');
  await fingers.spread([{ x: 300, y: 150 }, { x: 400, y: 150 }], [{ x: 200, y: 150 }, { x: 500, y: 150 }]);
  expect([await zoomed(), (await seen(page)).scale]).toEqual([1, expect.closeTo(3, 1)]);
});

for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1180, height: 820 }])
  test(`a browser that counts only what is in sight does not change the layout: ${size.width}×${size.height}`, async ({ page, origin }) => {
    await page.setViewportSize(size);
    await show(page, origin, turn());
    const layout = () => page.locator('.stage').evaluate((stage) => [stage.className, getComputedStyle(stage).width, getComputedStyle(stage).transform, document.querySelector<HTMLElement>('.own-tile')!.offsetWidth]);
    const before = await layout();
    await page.evaluate(({ width, height }) => {
      Object.defineProperty(visualViewport!, 'scale', { value: 2.5, configurable: true });
      Object.defineProperty(window, 'innerWidth', { value: width / 2.5, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: height / 2.5, configurable: true });
      dispatchEvent(new Event('resize'));
      visualViewport!.dispatchEvent(new Event('resize'));
    }, size);
    await page.waitForTimeout(100);
    expect(await layout()).toEqual(before);
  });

test('a large window is not enlarged', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const fingers = await Fingers.on(page);
  await show(page, origin, turn());
  await fingers.spread([{ x: 500, y: 300 }, { x: 600, y: 300 }], [{ x: 400, y: 300 }, { x: 700, y: 300 }]);
  expect(await page.locator('.viewport').evaluate((table) => (table as HTMLElement).style.transform)).toBe('');
});
