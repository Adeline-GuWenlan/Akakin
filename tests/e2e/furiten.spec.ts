/** A furiten player sees the sign 振聴 beside their own hand. Nobody else does, and it is there only as long as the furiten lasts. */
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { RoomView } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { JUNK, type Deal } from '../support/deal';
import { PLAYS, Table, start } from './moving';
import { LONG, POSITIONS, paintedRoom, show, withoutLight, type Painted } from './painted';
import { expect, showAll, test } from './rigged';
import { test as made } from './fixtures';

/** East waits for 1s 4s. South holds 1s. Nobody can call what is discarded. */
const HANDS: Deal['hands'] = ['234678m234p23s88s', '1sa258m147p36s1235z', '8s369m28p14s1236z', '4s19m369p2s123567z'];
/** 726×319 is what a notch and the home bar leave of 844×340. */
const WINDOWS = [[1280, 720], [1280, 600], [844, 390], [844, 340], [726, 319], [667, 331]] as const;

const sign = (page: Page) => page.getByTestId('furiten');

/** Everything that the server sends to each window */
function listen(context: BrowserContext): Map<Page, string[]> {
  const messages = new Map<Page, string[]>();
  context.on('page', (page) => page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void messages.set(page, [...(messages.get(page) ?? []), String(payload)]))));
  return messages;
}
/** East has the sign, also after a reload. The others have neither the sign nor a word about it. */
async function onlyEast(pages: Page[]): Promise<void> {
  const [east, ...others] = pages as [Page, ...Page[]];
  await expect(sign(east)).toBeVisible();
  await east.reload();
  await expect(east.getByRole('img', { name: 'Furiten', exact: true })).toBeVisible();
  await expect(sign(east)).toHaveText('振聴');
  await expect(sign(east).locator('.tile, img')).toHaveCount(0);
  for (const page of others) expect(await page.content()).not.toMatch(/furiten|振|聴/i);
}
/** Only East was ever told yes, and nobody was told a wait, East included. */
function nothingElse(pages: Page[], messages: Map<Page, string[]>): void {
  for (const [i, page] of pages.entries()) {
    const all = messages.get(page)!.join();
    expect(all).toContain('"furiten":false');
    expect(all.includes('"furiten":true')).toBe(i === 0);
    expect(all).not.toMatch(/"furiten":(?!true|false)|waits|missed/i);
  }
}

for (const [width, height] of [[1280, 720], [844, 390]] as const)
  test(`a missed win: the sign comes with the pass and goes with the next draw: ${width}×${height}`, async ({ table, context }) => {
    const messages = listen(context);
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
    await onlyEast(pages);
    expect(await hand()).toEqual(before);

    await table.discard(2, '9pb');
    await expect(sign(east)).toBeVisible();
    await table.discard(3, '9sa');
    await expect(east.getByTestId('drawn')).toBeVisible();
    await expect(sign(east)).toHaveCount(0);
    nothingElse(pages, messages);
  });

test('a missed win after a riichi: it stays for the rest of the hand, and goes with it', async ({ table, context }) => {
  const messages = listen(context);
  const pages = await table.open([{ hands: HANDS, draws: '9ma 9pa 9pb 9sa 9sb' }]);
  const [east] = pages as [Page];
  await table.press(0, 'Riichi');
  await table.discard(0, '9ma');
  await expect(sign(east)).toHaveCount(0);
  await table.discard(1, '1sa');
  await table.press(0, 'Pass');
  await onlyEast(pages);
  await table.discard(2, '9pb');
  await table.discard(3, '9sa');
  // 14 tiles, and then the server discards the drawn one.
  await expect(table.own(0, '9sb')).toBeVisible();
  await expect(sign(east)).toBeVisible();
  await table.runOutUntil(table.river(0, 0).locator('[data-tile="9sb"]'));
  await onlyEast(pages);
  await table.runOutUntil(east.getByTestId('result'));
  await expect(sign(east)).toHaveCount(0);
  nothingElse(pages, messages);
});

test('an own discard among the waits: it comes at once, and goes with a discard that changes the wait', async ({ table, context }) => {
  const messages = listen(context);
  const pages = await table.open([{ hands: ['234678m234p123s8s', JUNK[1], JUNK[2], JUNK[3]], draws: '8s 9pa 9pb 9sa 5sa' }]);
  const [east] = pages as [Page];
  await expect(sign(east)).toHaveCount(0);
  await table.discard(0, '1sa');
  await onlyEast(pages);
  for (const [seat, tile] of [[1, '9pa'], [2, '9pb'], [3, '9sa']] as const) await table.discard(seat, tile);
  await expect(table.own(0, '5sa')).toBeVisible();
  await expect(sign(east)).toBeVisible();
  await table.discard(0, '2sa');
  await expect(sign(east)).toHaveCount(0);
  nothingElse(pages, messages);
});

/** Everything else that a player can see. The sign may touch none of it. */
const OTHERS = [
  '.own-tile .tile', '.own-melds .tile', '.prompt', '.clock', '.time-up', '.actions button', '.chooser', '.switches button', '.words > *:not(.spoken)', '.river .tile',
  '.strip .tile', '.hand-info > *:not(.spoken)', '.middle', '.gear',
];
const touched = (page: Page) =>
  page.evaluate((others) => {
    const own = [...document.querySelectorAll('.furiten')].map((element) => element.getBoundingClientRect());
    const cut = own.filter((a) => a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight).map(() => 'the edge');
    const seen = [...document.querySelectorAll(others)].filter((element) => getComputedStyle(element).opacity !== '0');
    return [...cut, ...seen
      .filter((element) => own.some((a) => { const b = element.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }))
      .map((element) => `${element.className} ${element.textContent}`)];
  }, OTHERS.join());
const still = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().filter((one) => one.effect!.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)));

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
  made(`it stands beside the first tile, a little higher than that, and touches nothing in the fullest positions: ${width}×${height}`, async ({ page, origin }) => {
    made.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    const rooms: [string, () => RoomView][] = [
      ...Object.entries({ ...POSITIONS, full: FULL }).map(([name, position]): [string, () => RoomView] => [name, () => paintedRoom({ ...position, furiten: true })]),
      ['a claim', () => claimed(paintedRoom({ ...FULL, asked: true, furiten: true }))],
      ['the time is up', () => timeUp(paintedRoom({ ...FULL, asked: true, furiten: true }))],
      // The eyes of an Open Riichi above the first tiles
      ['open', () => paintedRoom({ ...POSITIONS['open hands']!, renewed: [0], furiten: true })],
    ];
    const { next } = await show(page, origin, rooms[0]![1]());
    let decisions = 1;
    for (const [name, position] of rooms) {
      const room = position();
      if (room.table!.decision) room.table!.decision.id = decisions += 1;
      next(room);
      await expect(sign(page), name).toBeVisible();
      // No tile is under the pointer, which would lift it.
      await page.mouse.move(width / 2, 2);
      await still(page);
      const [label, tile] = await Promise.all([sign(page), page.locator('.own-tile .tile').first()].map(async (one) => (await one.boundingBox())!));
      const scale = Math.min(1, height / 720) * (height < 500 ? 720 / height : 1);
      expect(tile!.x - label!.x - label!.width, name).toBeGreaterThan(2.5 * scale);
      expect(tile!.x - label!.x - label!.width, name).toBeLessThan(5.5 * scale);
      // As far above the tile as below it
      expect(Math.abs(label!.y + label!.height / 2 - tile!.y - tile!.height / 2), name).toBeLessThan(0.2);
      expect(label!.height / tile!.height, name).toBeGreaterThan(1.08);
      expect(label!.height / tile!.height, name).toBeLessThan(1.2);
      const [first, second] = await Promise.all([0, 1].map(async (i) => (await sign(page).locator('span').nth(i).boundingBox())!));
      expect(first!.y + first!.height).toBeLessThanOrEqual(second!.y + 0.1);
      expect(first!.x).toBeCloseTo(second!.x, 1);
      // The red leaves room on all sides.
      expect(first!.width / label!.width, name).toBeLessThan(0.82);
      expect((first!.height + second!.height) / label!.height, name).toBeLessThan(0.91);
      expect(first!.height * 0.94, 'characters that can be read').toBeGreaterThanOrEqual(21);
      expect(await touched(page), name).toEqual([]);
      // The tiles to choose from, and a lifted first tile, unless a riichi has locked the hand
      const free = page.locator('.own-tile[aria-disabled="false"]').first();
      if (name === 'a claim') await page.getByRole('button', { name: 'Chi', exact: true }).click();
      else if ((await free.count()) > 0) await free.click();
      else continue;
      await still(page);
      expect(await touched(page), `${name}, chosen`).toEqual([]);
      await page.keyboard.press('Escape');
    }
  });

made('on a phone your own name and the note about a new link are all there, with and without the sign', async ({ page, origin }) => {
  for (const [width, height] of [[844, 390], [667, 331], [640, 300]] as const) {
    await page.setViewportSize({ width, height });
    for (const renewed of [[], [0]] satisfies Seat[][])
      for (const name of ['Alice', 'Maximilian', LONG[3]!]) {
        const what = `${name}, ${renewed.length} links, ${width}×${height}`;
        const position: Painted = { ...POSITIONS['your turn']!, names: [name, 'Bruno', 'Chiyo', 'Dana'], renewed };
        const { next } = await show(page, origin, paintedRoom({ ...position, furiten: true }));
        const words = () =>
          page.locator('.bottom .words').evaluate((all) => {
            const texts = [...all.querySelectorAll('.player-name, .link-tag')].map((element) => {
              const { left, top, right, bottom } = element.getBoundingClientRect();
              return { left, top, right, bottom, cut: element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1 };
            });
            return { texts, width: innerWidth, height: innerHeight };
          });
        const shown = await words();
        const label = (await sign(page).boundingBox())!;
        expect(shown.texts, what).toHaveLength(1 + renewed.length);
        for (const { left, bottom } of shown.texts) {
          expect(left, what).toBeGreaterThanOrEqual(0);
          expect(bottom, what).toBeLessThanOrEqual(height);
        }
        // Only the longest possible name is shortened, as it was before.
        if (name === 'Alice' || (name === 'Maximilian' && !renewed.length)) expect(shown.texts[0]!.cut, what).toBe(false);
        if (renewed.length) {
          expect(shown.texts[1]!.cut, what).toBe(false);
          expect(shown.texts[1]!.right, what).toBeLessThanOrEqual(label.x);
          expect(shown.texts[1]!.top, what).toBeGreaterThanOrEqual(shown.texts[0]!.bottom - 3);
        }
        next(paintedRoom(position));
        await expect(sign(page)).toHaveCount(0);
        expect(await words(), what).toEqual(shown);
      }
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
      const what = `${own.join()}, ${width}×${height}`;
      next(paintedRoom({ ...position, furiten: true }));
      await expect(sign(page), what).toBeVisible();
      await still(page);
      expect(await feet(melds), what).toEqual(standing);
      expect(await touched(page), what).toEqual([]);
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
    await expect(sign(east)).toBeVisible();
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
  await withoutLight(page);
  for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const) {
    await page.setViewportSize({ width, height });
    for (const name of ['your turn', 'open hands', 'your own four kans']) {
      const { next } = await show(page, origin, paintedRoom(POSITIONS[name]!));
      await still(page);
      await page.mouse.move(width / 2, height / 2);
      const clear = await page.screenshot();
      next(paintedRoom({ ...POSITIONS[name]!, furiten: true }));
      await expect(sign(page)).toBeVisible();
      const { x, y, width: w, height: h } = (await sign(page).boundingBox())!;
      // Its own edges may lie between two pixels.
      const [above, left, right, below] = [Math.floor(y) - 1, Math.floor(x) - 1, Math.ceil(x + w) + 1, Math.ceil(y + h) + 1];
      const clips = [{ x: 0, y: 0, width, height: above }, { x: 0, y: 0, width: left, height }, { x: right, y: 0, width: width - right, height }, { x: 0, y: below, width, height: height - below }]
        // On a phone it ends at the lower edge of the screen.
        .filter((clip) => clip.width > 0 && clip.height > 0);
      const around = async () => {
        await still(page);
        const parts: Buffer[] = [];
        for (const clip of clips) parts.push(await page.screenshot({ clip }));
        return parts;
      };
      const shown = await around();
      next(paintedRoom(POSITIONS[name]!));
      await expect(sign(page)).toHaveCount(0);
      expect((await around()).map((part, i) => part.equals(shown[i]!)), `${name}, ${width}×${height}`).toEqual(clips.map(() => true));
      expect((await page.screenshot()).equals(clear)).toBe(true);
    }
  }
});

made('white characters of its own font stand on a red that runs from half transparent at the left to solid at the right', async ({ page, origin }) => {
  const browser = await page.context().newCDPSession(page);
  for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const) {
    await page.setViewportSize({ width, height });
    await show(page, origin, paintedRoom({ ...POSITIONS['your turn']!, furiten: true }));
    await still(page);
    await browser.send('DOM.enable');
    await browser.send('CSS.enable');
    const { root } = await browser.send('DOM.getDocument');
    const { nodeIds } = await browser.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.furiten span' });
    for (const nodeId of nodeIds) {
      const { fonts } = await browser.send('CSS.getPlatformFontsForNode', { nodeId });
      expect(fonts.map(({ familyName, isCustomFont, glyphCount }) => `${familyName} ${isCustomFont} ${glyphCount}`)).toEqual(['Akakin Furiten true 1']);
    }
    // The same picture on black and on white felt tells how much of the felt is seen through the sign.
    const { x, y, width: w, height: h } = (await sign(page).boundingBox())!;
    const clip = { x: Math.ceil(x), y: Math.ceil(y), width: Math.floor(x + w) - Math.ceil(x), height: Math.floor(y + h) - Math.ceil(y) };
    const shots: string[] = [];
    for (const felt of ['#000', '#fff']) {
      await page.locator('.viewport').evaluate((element, felt) => void ((element as HTMLElement).style.background = felt), felt);
      shots.push((await page.screenshot({ clip })).toString('base64'));
    }
    const { columns, white } = await page.evaluate(async (shots) => {
      const [black, light] = await Promise.all(shots.map(async (shot) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))]));
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, image.width, image.height);
      }));
      const { width, height } = black!;
      const at = (data: ImageData, x: number, y: number) => [...data.data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];
      // One line near the lower edge, where no character is. The corners are round.
      const columns = [3, Math.floor(width / 2), width - 4].map((x) => {
        const [dark, bright] = [at(black!, x, height - 2), at(light!, x, height - 2)];
        return { solid: 1 - (bright[2]! - dark[2]!) / 255, dark };
      });
      const white = [0, 0];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (Math.min(...at(black!, x, y)) > 200) white[y < height / 2 ? 0 : 1]! += 1;
      return { columns, white: white.map((n) => n / (width * height)) };
    }, shots);
    const [left, middle, right] = columns as [typeof columns[0], typeof columns[0], typeof columns[0]];
    expect(left!.solid).toBeGreaterThan(0.45);
    expect(left!.solid).toBeLessThan(0.65);
    expect(middle!.solid).toBeGreaterThan(left!.solid + 0.1);
    expect(right!.solid).toBeGreaterThan(middle!.solid + 0.1);
    // Three pixels before its end
    expect(right!.solid).toBeGreaterThan(0.9);
    for (const { dark: [red, green, blue] } of columns) expect(red!).toBeGreaterThan(4 * Math.max(green!, blue!));
    for (const share of white) expect(share, `${width}×${height}`).toBeGreaterThan(0.03);
  }
  // Without a glyph, a browser would draw the empty box of the font. 聽 and 听 are other characters, and not in it.
  const shapes = await page.evaluate(() => {
    const pen = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('2d')!;
    return [...'振聴聽听'].map((text) => {
      pen.clearRect(0, 0, 100, 100);
      pen.font = '80px "Akakin Furiten"';
      pen.fillText(text, 5, 80);
      return pen.canvas.toDataURL();
    });
  });
  expect(new Set(shapes.slice(0, 3)).size).toBe(3);
});

made('it takes no click, and it comes without blinking, or at once for a player who asks for less motion', async ({ page, origin }) => {
  const { next } = await show(page, origin, paintedRoom(POSITIONS['your turn']!));
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    next(paintedRoom({ ...POSITIONS['your turn']!, furiten: true }));
    await expect(sign(page)).toBeVisible();
    const runs = await sign(page).evaluate((element) => {
      const { animationName, animationDuration, animationIterationCount } = getComputedStyle(element);
      return animationName === 'none' ? null : [parseFloat(animationDuration) <= 0.2, animationIterationCount];
    });
    expect(runs).toEqual(reducedMotion === 'reduce' ? null : [true, '1']);
    const { x, y, width, height } = (await sign(page).boundingBox())!;
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('.furiten, button'), [x + width / 2, y + height / 2])).toBeNull();
    next(paintedRoom(POSITIONS['your turn']!));
    await expect(sign(page)).toHaveCount(0);
  }
});

made('no tile on its way runs into it', async ({ page, origin }) => {
  made.setTimeout(60_000);
  const table = new Table(page, start(PLAYS['the drawn tile']!), 0);
  const room = table.room.bind(table);
  table.room = () => ({ ...room(), table: { ...room().table!, furiten: true } });
  await table.open(origin);
  for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const) {
    await page.setViewportSize({ width, height });
    for (const [name, play] of Object.entries(PLAYS)) {
      await table.hold(false);
      await table.set(start(play), 0);
      await table.hold();
      play.act(table.game);
      await table.send();
      expect(await page.locator('.moves > *').count(), name).toBeGreaterThan(0);
      for (let time = 0; time <= 600; time += 50) {
        await table.seek(time);
        const over = await page.evaluate(() => {
          const sign = document.querySelector('.furiten')!.getBoundingClientRect();
          return [...document.querySelectorAll('.moves > *, .own-tile .tile')].filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.left < sign.right && box.right > sign.left && box.top < sign.bottom && box.bottom > sign.top;
          }).length;
        });
        expect(over, `${name} after ${time} ms, ${width}×${height}`).toBe(0);
      }
    }
  }
});
