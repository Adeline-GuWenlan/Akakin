/** The light that passes over the dora, for every player who has not switched it off. */
import type { Page } from '@playwright/test';
import { TILES, doraFrom, isRed, isSpecial, isTileId, kindOf, type TileId } from '../../src/engine/tiles';
import { expect, test } from './fixtures';
import { POSITIONS, paint, paintedRoom, show } from './painted';

const choose = async (page: Page, name: 'On' | 'Off') => {
  await page.getByRole('button', { name: 'Table settings' }).click();
  await page.getByRole('region', { name: 'Table settings' }).getByRole('radio', { name, exact: true }).check();
  await page.keyboard.press('Escape');
};
const tilesOf = async (page: Page, selector: string) =>
  (await page.locator(selector).evaluateAll((all) => all.map((tile) => (tile as HTMLElement).dataset.tile!))).filter((tile): tile is TileId => isTileId(tile));

test('for a new player every dora shines and nothing else, until they switch it off', async ({ page, origin }) => {
  let dora = 0, plainRed = 0;
  for (const name of ['large numbers', 'your turn', 'open hands', 'your own four kans']) {
    await paint(page, origin, { ...POSITIONS[name]!, dora: 5 });
    const kinds = (await tilesOf(page, '.hand-info .tile[data-tile]')).map(doraFrom);
    expect(kinds).toHaveLength(5);
    const all = await tilesOf(page, '.stage .tile[data-tile]:not(.hand-info *)');
    const shining = await tilesOf(page, '.stage .tile[data-tile]:has(> .shine)');
    expect(shining.sort(), name).toEqual(all.filter((tile) => kinds.includes(kindOf(tile))).sort());
    dora += shining.length;
    plainRed += all.filter((tile) => isRed(tile) && !shining.includes(tile)).length;
  }
  // The positions have both, so that the test means something.
  expect(dora).toBeGreaterThan(10);
  expect(plainRed).toBeGreaterThan(0);
  await choose(page, 'Off');
  await expect(page.locator('.stage .shine')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('table')).toBeVisible();
  await expect(page.locator('.stage .shine')).toHaveCount(0);
  await choose(page, 'On');
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
});

test('it shines on a phone too', async ({ page, origin }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await paint(page, origin, { ...POSITIONS['large numbers']!, dora: 5 });
  await expect(page.locator('.stage.phone .shine')).not.toHaveCount(0);
});

test('the light takes between one and a half and two seconds, comes back after 3.7, and passes over all dora at once', async ({ page, origin }) => {
  await paint(page, origin, { ...POSITIONS['large numbers']!, dora: 5 });
  for (const wait of [0, 900]) {
    // Whenever a light appears, it counts from the same moment. So a dora that is drawn later joins the others.
    await page.waitForTimeout(wait);
    await choose(page, 'On');
    const lights = await page.locator('.stage .shine').evaluateAll((all) =>
      all.map((light) => {
        const [animation] = light.getAnimations({ subtree: true });
        const effect = animation!.effect as KeyframeEffect;
        return { pass: effect.getKeyframes()[1]!.computedOffset * Number(effect.getComputedTiming().duration), cycle: effect.getComputedTiming().duration, start: animation!.startTime, runs: animation!.playState };
      }),
    );
    expect(lights.length).toBeGreaterThan(3);
    for (const { pass, cycle, start, runs } of lights) {
      expect(pass).toBeGreaterThanOrEqual(1500);
      expect(pass).toBeLessThanOrEqual(2000);
      expect(cycle).toBe(3700);
      expect({ start, runs }).toEqual({ start: 0, runs: 'running' });
    }
    await choose(page, 'Off');
  }
});

test('the light passes over every kind and every special tile', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await paint(page, origin, {});
  const change: Record<string, number> = {};
  for (let first = 0; first < 34; first += 5) {
    // Five kinds are dora at once: the special tiles of each, and one ordinary tile.
    const kinds = [0, 1, 2, 3, 4].map((more) => (first + more) % 34);
    const tiles = kinds.flatMap((kind) => {
      const all = TILES.filter((tile) => kindOf(tile) === kind);
      return [...all.filter(isSpecial), all.find((tile) => !isSpecial(tile))!];
    });
    const room = paintedRoom({ rivers: [1, 0, 0, 0] });
    room.table!.doraIndicators = kinds.map((kind) => TILES.findLast((tile) => doraFrom(tile) === kind)!);
    room.table!.players[0]!.discards = tiles.map((tile) => ({ tile, drawn: false, riichi: false, calledBy: null }));
    await show(page, origin, room);
    // Only the river is in the pictures.
    const clip = { x: 540, y: 448, width: 210, height: 190 };
    const boxes = await page.locator('.seat-area.bottom .river .tile').evaluateAll((all, { x: left, y: top }) =>
      all.map((tile) => { const { x, y, width, height } = tile.getBoundingClientRect(); return { name: (tile as HTMLElement).dataset.tile!, x: x - left, y: y - top, width, height }; }), clip);
    expect(boxes).toHaveLength(tiles.length);
    const shots: string[] = [];
    for (let i = 0; i <= 6; i++) {
      await page.evaluate((part) => {
        for (const light of document.querySelectorAll('.stage .shine')) {
          const [animation] = light.getAnimations({ subtree: true });
          animation!.pause();
          animation!.currentTime = 1598 * part;
        }
      }, i / 6);
      shots.push((await page.screenshot({ clip })).toString('base64'));
    }
    // How much the average pixel of the tile differs from the tile without light, at the moment when it differs most
    Object.assign(change, await page.evaluate(async ([shots, boxes]) => {
      const canvases = await Promise.all(shots.map(async (shot) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))]));
        const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        canvas.drawImage(image, 0, 0);
        return canvas;
      }));
      return Object.fromEntries(boxes.map(({ name, x, y, width, height }) => {
        const [rest, ...lit] = canvases.map((canvas) => canvas.getImageData(Math.ceil(x), Math.ceil(y), Math.floor(width) - 1, Math.floor(height) - 1).data);
        return [name, Math.max(...lit.map((data) => data.reduce((sum, value, i) => sum + Math.abs(value - rest![i]!), 0) / (data.length * 0.75)))];
      }));
    }, [shots, boxes] as const));
  }
  expect(new Set(Object.keys(change).filter((tile) => isTileId(tile) && isSpecial(tile))).size).toBe(17);
  expect(new Set(Object.keys(change).map((tile) => kindOf(tile as TileId))).size).toBe(34);
  const all = Object.values(change);
  test.info().annotations.push({ type: 'change', description: JSON.stringify(change) });
  // White light shows least on the empty face of an ordinary Haku. The owner prefers that to a stronger color.
  expect(Math.min(...all), JSON.stringify(change)).toBeGreaterThan(4);
  expect(Math.min(...Object.entries(change).filter(([tile]) => isSpecial(tile as TileId)).map(([, much]) => much)), JSON.stringify(change)).toBeGreaterThan(8);
});

test('nothing moves for a player whose system asks for less motion', async ({ page, origin }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await paint(page, origin, { ...POSITIONS['large numbers']!, dora: 5 });
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
  await expect(page.locator('.stage .shine').first()).toBeVisible();
  expect(await page.locator('.stage .shine').evaluateAll((all) => all.flatMap((light) => light.getAnimations({ subtree: true })).length)).toBe(0);
});
