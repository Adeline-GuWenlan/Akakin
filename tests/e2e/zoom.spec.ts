/** Somebody on a phone wants to look closer (T23): that never costs the turn. */
import type { Page } from '@playwright/test';
import type { Action } from '../../src/engine/types';
import type { TileId } from '../../src/engine/tiles';
import type { ClientMessage, RoomView } from '../../src/shared/protocol';
import { JUNK, type Deal } from '../support/deal';
import { Fingers, type Point } from './fingers';
import { POSITIONS, paintedRoom, show, type Painted } from './painted';
import { expect, test } from './rigged';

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
