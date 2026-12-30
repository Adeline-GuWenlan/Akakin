/** The light that passes over the dora, for a player who wants it. */
import type { Page } from '@playwright/test';
import { doraFrom, isRed, isTileId, kindOf, type TileId } from '../../src/engine/tiles';
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';

const choose = async (page: Page, name: 'On' | 'Off') => {
  await page.getByRole('button', { name: 'Table settings' }).click();
  await page.getByRole('region', { name: 'Table settings' }).getByRole('radio', { name, exact: true }).check();
  await page.keyboard.press('Escape');
};
const tilesOf = async (page: Page, selector: string) =>
  (await page.locator(selector).evaluateAll((all) => all.map((tile) => (tile as HTMLElement).dataset.tile!))).filter((tile): tile is TileId => isTileId(tile));

test('nothing shines until a player asks for it, and then every dora does and nothing else', async ({ page, origin }) => {
  let dora = 0, plainRed = 0;
  for (const [i, name] of ['large numbers', 'your turn', 'open hands', 'your own four kans'].entries()) {
    await paint(page, origin, { ...POSITIONS[name]!, dora: 5 });
    if (i === 0) {
      await expect(page.locator('.stage .shine')).toHaveCount(0);
      await choose(page, 'On');
    }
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
  await page.reload();
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
  await choose(page, 'Off');
  await expect(page.locator('.stage .shine')).toHaveCount(0);
});

test('the light takes between one and a half and two seconds, and passes over all dora at once', async ({ page, origin }) => {
  await paint(page, origin, { ...POSITIONS['large numbers']!, dora: 5 });
  for (const wait of [0, 900]) {
    // Whenever a light appears, it keeps to the clock of the page. So a dora that is drawn later joins the others.
    await page.waitForTimeout(wait);
    await choose(page, 'On');
    const lights = await page.locator('.stage .shine').evaluateAll((all) => {
      const now = performance.now();
      return all.map((light) => {
        const effect = light.getAnimations({ subtree: true })[0]!.effect as KeyframeEffect;
        const { duration, progress } = effect.getComputedTiming();
        const every = Number(duration), late = (((progress! * every - now) % every) + every) % every;
        return { pass: effect.getKeyframes()[1]!.computedOffset * every, off: Math.min(late, every - late) };
      });
    });
    expect(lights.length).toBeGreaterThan(3);
    for (const { pass, off } of lights) {
      expect(pass).toBeGreaterThanOrEqual(1500);
      expect(pass).toBeLessThanOrEqual(2000);
      expect(off).toBeLessThan(120);
    }
    await choose(page, 'Off');
  }
});

test('nothing moves for a player whose system asks for less motion', async ({ page, origin }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await paint(page, origin, { ...POSITIONS['large numbers']!, dora: 5 });
  await choose(page, 'On');
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
  expect(await page.locator('.stage .shine').evaluateAll((all) => all.flatMap((light) => light.getAnimations({ subtree: true })).length)).toBe(0);
});
