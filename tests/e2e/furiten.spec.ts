/** What a furiten player waits for lies in dim grey beside their own hand, in nobody else's window, and only as long as it lasts. */
import type { Locator, Page } from '@playwright/test';
import type { Kind, TileId } from '../../src/engine/tiles';
import type { RoomView } from '../../src/shared/protocol';
import { JUNK, type Deal } from '../support/deal';
import { POSITIONS, paintedRoom, show, type Painted } from './painted';
import { expect, showAll, test } from './rigged';
import { test as made } from './fixtures';

/** East waits for 1s 4s. South holds 1s. Nobody can call what is discarded. */
const HANDS: Deal['hands'] = ['234678m234p23s88s', '1sa258m147p36s1235z', '8s369m28p14s1236z', '4s19m369p2s123567z'];
/** 726×319 is what a notch and the home bar leave of 844×340. */
const WINDOWS = [[1280, 720], [1280, 600], [844, 390], [844, 340], [726, 319], [667, 331]] as const;

const sign = (page: Page) => page.getByTestId('furiten');

for (const [width, height] of [[1280, 720], [844, 390]] as const)
  test(`a player who waits for 1s and 4s and passes sees both until the next draw: ${width}×${height}`, async ({ table, context }) => {
    const messages = new Map<Page, string[]>();
    context.on('page', (page) => page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void messages.set(page, [...(messages.get(page) ?? []), String(payload)]))));
    const pages = await table.open([{ hands: HANDS, draws: '9ma 9pa 9pb 9sa 9sb' }]);
    const [east] = pages as [Page];
    await east.setViewportSize({ width, height });
    await table.discard(0, '9ma');
    await table.discard(1, '1sa');
    await expect(table.action(0, 'Ron')).toBeVisible();
    await expect(sign(east)).toHaveCount(0);
    const hand = () => east.locator('.own-tile .tile').evaluateAll((all) => all.map((tile) => JSON.stringify(tile.getBoundingClientRect())));
    const before = await hand();

    await table.press(0, 'Pass');
    await expect(sign(east)).toBeVisible();
    await expect(east.getByRole('img', { name: 'Furiten: 1 sou, 4 sou', exact: true })).toBeVisible();
    await expect(sign(east)).toHaveText('Furiten');
    await expect(sign(east).locator('.tile')).toHaveCount(2);
    expect(await hand()).toEqual(before);

    await east.reload();
    await expect(east.getByRole('img', { name: 'Furiten: 1 sou, 4 sou', exact: true })).toBeVisible();

    await table.discard(2, '9pb');
    await expect(sign(east)).toBeVisible();
    await table.discard(3, '9sa');
    await expect(east.getByTestId('drawn')).toBeVisible();
    await expect(sign(east)).toHaveCount(0);

    for (const page of pages.slice(1)) {
      expect(await page.content()).not.toMatch(/furiten/i);
      expect(messages.get(page)!.join()).not.toMatch(/"furiten":(?!null)/);
    }
    expect(messages.get(east)!.join()).toContain('"furiten":[18,21]');
  });

test('after a riichi it stays for the rest of the hand, and goes with it', async ({ table }) => {
  const [east] = (await table.open([{ hands: HANDS, draws: '9ma 9pa 9pb 9sa 9sb' }])) as [Page];
  await table.press(0, 'Riichi');
  await table.discard(0, '9ma');
  await expect(sign(east)).toHaveCount(0);
  await table.discard(1, '1sa');
  await table.press(0, 'Pass');
  await expect(sign(east)).toBeVisible();
  await table.discard(2, '9pb');
  await table.discard(3, '9sa');
  // 14 tiles, and then the server discards the drawn one.
  await expect(table.own(0, '9sb')).toBeVisible();
  await expect(sign(east)).toBeVisible();
  await table.runOutUntil(table.river(0, 0).locator('[data-tile="9sb"]'));
  await expect(sign(east)).toBeVisible();
  await table.runOutUntil(east.getByTestId('result'));
  await expect(sign(east)).toHaveCount(0);
});

test('an own discard among the waits shows it at once, and a discard that changes the wait ends it', async ({ table }) => {
  const [east] = (await table.open([{ hands: ['234678m234p123s8s', JUNK[1], JUNK[2], JUNK[3]], draws: '8s 9pa 9pb 9sa 5sa' }])) as [Page];
  await table.discard(0, '1sa');
  await expect(sign(east)).toHaveAccessibleName('Furiten: 1 sou, 4 sou');
  for (const [seat, tile] of [[1, '9pa'], [2, '9pb'], [3, '9sa']] as const) await table.discard(seat, tile);
  await expect(table.own(0, '5sa')).toBeVisible();
  await expect(sign(east)).toBeVisible();
  await table.discard(0, '2sa');
  await expect(sign(east)).toHaveCount(0);
});

const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33] as Kind[];
const WAITS = [[31], [18, 21], [0, 3, 6, 9], [3, 4, 13, 22, 33], [0, 1, 2, 3, 4, 5, 6, 7, 8], ORPHANS] as Kind[][];

/** Everything else that a player can see. The grey tiles may touch none of it. */
const OTHERS = [
  '.own-tile .tile', '.own-melds .tile', '.prompt', '.clock', '.time-up', '.actions button', '.chooser', '.switches button', '.words > *:not(.spoken)', '.river .tile',
  '.strip .tile', '.hand-info > *:not(.spoken)', '.middle', '.gear',
];
const touched = (page: Page) =>
  page.evaluate((others) => {
    const own = [...document.querySelectorAll('.furiten .caption, .furiten .tile')].map((element) => element.getBoundingClientRect());
    const cut = own.filter((a) => a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight).map(() => 'the edge');
    const seen = [...document.querySelectorAll(others)].filter((element) => getComputedStyle(element).opacity !== '0');
    return [...cut, ...seen
      .filter((element) => own.some((a) => { const b = element.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }))
      .map((element) => `${element.className} ${element.textContent}`)];
  }, OTHERS.join());
const still = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));

/** A claim with every button, and with three ways to call chi */
const claimed = (room: RoomView): RoomView => {
  const table = room.table!;
  const pairs = [0, 1, 2].map((i) => table.hand.slice(i, i + 2));
  table.drawn = null;
  table.active = null;
  table.decision = { id: 1, actions: [{ type: 'ron' }, ...pairs.map((tiles) => ({ type: 'chi' as const, tiles })), { type: 'pon', tiles: pairs[0]! }, { type: 'kan', tiles: table.hand.slice(0, 3) }, { type: 'pass' }] };
  return room;
};
const timeUp = (room: RoomView): RoomView => {
  room.table!.clock = { freeUntil: Date.now() - 1, deadline: Date.now() - 1, reserve: 0 };
  return room;
};
const FULL: Painted = { ...POSITIONS['your own long name']!, renewed: [0, 3], offline: [3], melds: [[], ['kakan', 'kakan'], ['ankan', 'pon'], ['chi', 'pon', 'kakan']], rivers: [18, 18, 18, 18] };

for (const [width, height] of WINDOWS)
  made(`it covers nothing in the fullest positions, and its tiles can be read: ${width}×${height}`, async ({ page, origin }) => {
    made.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    const rooms: [string, (furiten: Kind[]) => RoomView][] = [
      ...Object.entries({ ...POSITIONS, full: FULL }).map(([name, position]): [string, (furiten: Kind[]) => RoomView] => [name, (furiten) => paintedRoom({ ...position, furiten })]),
      ['a claim', (furiten) => claimed(paintedRoom({ ...FULL, asked: true, furiten }))],
      ['the time is up', (furiten) => timeUp(paintedRoom({ ...FULL, asked: true, furiten }))],
    ];
    const { next } = await show(page, origin, rooms[0]![1](WAITS[0]!));
    let decisions = 1;
    for (const [name, position] of rooms)
      for (const furiten of WAITS) {
        const what = `${name}, ${furiten.length} kinds`;
        const room = position(furiten);
        if (room.table!.decision) room.table!.decision.id = decisions += 1;
        next(room);
        await expect(sign(page).locator('.tile'), what).toHaveCount(furiten.length);
        await still(page);
        expect(await touched(page), what).toEqual([]);
        const tile = Math.min(...(await sign(page).locator('.tile').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))));
        // As wide as in a river, or a little less on a phone. Only the rare long rows are small there.
        const least = height >= 500 ? 30 * (height / 720) : furiten.length <= 4 ? 14 : 9.5;
        expect(tile, what).toBeGreaterThanOrEqual(least);
        // The tiles to choose from, and a lifted tile, unless a riichi has locked the hand
        const free = page.locator('.own-tile[aria-disabled="false"]').first();
        if (name === 'a claim') await page.getByRole('button', { name: 'Chi', exact: true }).click();
        else if ((await free.count()) > 0) await free.click();
        else continue;
        await still(page);
        expect(await touched(page), `${what}, chosen`).toEqual([]);
        await page.keyboard.press('Escape');
      }
  });

made('beside the fullest melds of your own it touches nothing, and they stand on the same line with and without it', async ({ page, origin }) => {
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    for (const own of [['kakan', 'pon', 'daiminkan', 'chi'], ['kakan', 'kakan', 'daiminkan', 'kakan'], ['pon', 'chi', 'pon']] as Painted['melds'] & {}) {
      const position: Painted = { ...FULL, melds: [own, ...FULL.melds!.slice(1, 3), ['chi', 'pon']], asked: true };
      const { next } = await show(page, origin, paintedRoom(position));
      await still(page);
      const melds = page.locator('.own-melds');
      await expect(melds.locator('.tile.sideways')).toHaveCount(own.length);
      const standing = await feet(melds);
      expect(standing).toHaveLength(1);
      for (const furiten of WAITS) {
        const what = `${own.join()}, ${furiten.length} kinds, ${width}×${height}`;
        next(paintedRoom({ ...position, furiten }));
        await expect(sign(page).locator('.tile'), what).toHaveCount(furiten.length);
        await still(page);
        expect(await feet(melds), what).toEqual(standing);
        expect(await touched(page), what).toEqual([]);
      }
    }
  }
});

/** The lower edges of all tiles in here. They stand on one line if these are the same. */
const feet = (place: Locator) => place.locator('.tile').evaluateAll((all) => [...new Set(all.map((tile) => Math.round(tile.getBoundingClientRect().bottom * 10) / 10))]);

/** East calls a pon and waits for 1s 4s. West discards 1s, and South, after a riichi, 4s. */
const WHOLE: Deal = {
  hands: ['234678m23s88s55z3za', '123456789p666z5za', '369m1sa59s247p2z3z4z7z', '147m57s147p2z3z4z7z9s'],
  draws: '4za 1z 9ma 1mb 9pa 2za 4sa',
};

for (const [width, height] of [[1280, 720], [844, 390]] as const)
  test(`a whole hand with a pon, a missed win, a riichi and the win after all: ${width}×${height}`, async ({ table }) => {
    const pages = await table.open([WHOLE]);
    const [east] = pages as [Page];
    await east.setViewportSize({ width, height });
    await table.discard(0, '4za');
    await table.own(1, '5za').click();
    await table.own(1, '5za').click();
    await table.press(0, 'Pon');
    await table.discard(0, '3za');
    const melds = east.locator('.own-melds');
    await expect(melds.locator('.tile.sideways')).toHaveCount(1);
    await expect.poll(async () => (await feet(melds)).length).toBe(1);
    const standing = await feet(melds);

    await table.press(1, 'Riichi');
    await table.discard(1, '9ma');
    await expect(east.locator('.river .sideways[data-tile="9ma"]')).toBeVisible();
    await table.discard(2, '1sa');
    await table.press(0, 'Pass');
    await expect(sign(east)).toHaveAccessibleName('Furiten: 1 sou, 4 sou');
    await still(east);
    expect(await feet(melds)).toEqual(standing);
    expect(await touched(east)).toEqual([]);
    for (const page of pages.slice(1)) expect(await page.content()).not.toMatch(/furiten/i);

    await table.discard(3, '9pa');
    await expect(table.own(0, '2za')).toBeVisible();
    await expect(sign(east)).toHaveCount(0);
    await table.discard(0, '2za');
    await table.runOutUntil(table.action(0, 'Ron'));
    await table.press(0, 'Ron');
    await showAll(east);
    await expect(east.getByTestId('win-0')).toContainText('Ron from Player 1');
    await expect(sign(east)).toHaveCount(0);
    const won = east.locator('.win-hand');
    await expect(won.locator('.tile')).toHaveCount(14);
    await expect(won.locator('.tile.sideways')).toHaveCount(1);
    expect(await feet(won)).toHaveLength(1);
  });

made('nothing moves when it comes and goes, to the last pixel', async ({ page, origin }) => {
  for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const) {
    await page.setViewportSize({ width, height });
    for (const name of ['your turn', 'open hands', 'your own four kans']) {
      const { next } = await show(page, origin, paintedRoom(POSITIONS[name]!));
      await still(page);
      await page.mouse.move(width / 2, height / 2);
      const clear = await page.screenshot();
      next(paintedRoom({ ...POSITIONS[name]!, furiten: ORPHANS }));
      await expect(sign(page)).toBeVisible();
      const { x, y, width: w, height: h } = (await sign(page).boundingBox())!;
      // Its own edges may lie between two pixels.
      const [above, right, below] = [Math.floor(y) - 1, Math.ceil(x + w) + 1, Math.ceil(y + h) + 1];
      const clips = [{ x: 0, y: 0, width, height: above }, { x: right, y: 0, width: width - right, height }, { x: 0, y: below, width, height: height - below }];
      const around = async () => {
        await still(page);
        const parts: Buffer[] = [];
        for (const clip of clips) parts.push(await page.screenshot({ clip }));
        return parts;
      };
      const shown = await around();
      next(paintedRoom(POSITIONS[name]!));
      await expect(sign(page)).toHaveCount(0);
      expect((await around()).map((part, i) => part.equals(shown[i]!)), `${name}, ${width}×${height}`).toEqual([true, true, true]);
      expect((await page.screenshot()).equals(clear)).toBe(true);
    }
  }
});

made('the grey tiles are no tiles of the table: no id, no light, no shine, and nothing to press', async ({ page, origin }) => {
  await page.addInitScript(() => localStorage.setItem('akakin:look', JSON.stringify({ shine: 'on' })));
  const room = paintedRoom({ ...POSITIONS['your turn']!, furiten: [0, 1, 18] as Kind[] });
  room.table!.doraIndicators = ['9ma', '1ma'] as TileId[];
  await show(page, origin, room);
  expect(await page.locator('.own-hand .shine').count()).toBeGreaterThan(0);
  await expect(sign(page).locator('[data-tile], [data-kind], [data-face], .shine, button')).toHaveCount(0);
  await page.locator('.own-tile .tile[data-face="0"]').first().hover();
  await expect(page.locator('.own-tile .tile.alike')).not.toHaveCount(0);
  await expect(sign(page).locator('.alike')).toHaveCount(0);
  const box = (await sign(page).locator('.tile').first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.tile.alike')).toHaveCount(0);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('.furiten'), [box.x + 5, box.y + 5])).toBeNull();
  // The same faces as on the table, only grey
  const picture = (place: string) => page.locator(place).first().getAttribute('src');
  expect(await picture('.furiten img')).toBe(await picture('.own-tile [data-tile^="1m"] img'));
  const filters = await sign(page).locator('.tile').evaluateAll((all) => all.map((tile) => getComputedStyle(tile).filter));
  expect(new Set(filters)).toEqual(new Set(['grayscale(1) brightness(0.62)']));
});
