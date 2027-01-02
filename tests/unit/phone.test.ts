import { expect, test } from 'vitest';
import { SIDE_ROW, buttonRows, fit, layOut, linesOf, phoneSizes, riverTile } from '../../src/client/table/phone';
import type { Meld } from '../../src/engine/scoring/types';

const window = (width: number, height: number) => fit({ width, height }, { width, height });

test('only a window with a short side is a phone', () => {
  for (const [width, height] of [[1280, 720], [1280, 600], [1024, 768], [768, 1024], [820, 1180], [600, 960], [960, 520]] as const) {
    expect(window(width, height)).toEqual({ phone: null, scale: Math.min(width / 1280, height / 720) });
  }
  for (const [width, height] of [[844, 390], [667, 331], [932, 430], [915, 412]] as const) expect(window(width, height)).toMatchObject({ phone: { width, height }, scale: 1 });
});

test('a phone held upright shows what it shows in landscape, scaled down to its width', () => {
  expect(window(390, 844)).toMatchObject({ phone: { width: 844, height: 390 }, scale: 390 / 844 });
  const notch = fit({ width: 390, height: 844 }, { width: 390, height: 763 });
  expect(notch).toMatchObject({ phone: { width: 844, height: 390 }, scale: 390 / 844 });
});

test('a window that is even smaller shows the least layout, scaled down', () => {
  const { phone, scale } = window(568, 280);
  expect(phone!.width).toBeGreaterThanOrEqual(640);
  expect(phone!.height).toBeGreaterThanOrEqual(300);
  expect(phone!.width * scale).toBeCloseTo(568);
});

test('the own hand has the same size whatever the height is, so that the bars of a browser do not move it', () => {
  const hands = [300, 340, 390, 412].map((height) => phoneSizes(844, height));
  expect(new Set(hands.map(({ own }) => own)).size).toBe(1);
  expect(new Set(hands.map(({ handLeft }) => handLeft)).size).toBe(1);
});

test('a river with more rows has smaller tiles and is not higher', () => {
  const sizes = phoneSizes(844, 340);
  const high = (tiles: number) => Math.ceil(tiles / 6) * ((riverTile(sizes, tiles) * 4) / 3 + 1);
  for (const tiles of [19, 24, 25]) {
    expect(riverTile(sizes, tiles)).toBeLessThan(sizes.river);
    expect(high(tiles)).toBeLessThanOrEqual(high(18));
  }
});

test('melds are not broken into two lines, and shown tiles may be', () => {
  const pon = { type: 'pon' } as Meld;
  const [kan, added] = [{ type: 'daiminkan' } as Meld, { type: 'kakan' } as Meld];
  expect(linesOf({ melds: [kan, pon], shown: null }, 20, 160)).toHaveLength(2);
  expect(linesOf({ melds: [], shown: null }, 20, 150)).toHaveLength(0);
  expect(linesOf({ melds: [pon, pon], shown: null }, 20, 150)).toHaveLength(1);
  expect(linesOf({ melds: [pon, pon, pon], shown: null }, 20, 150)).toHaveLength(2);
  expect(linesOf({ melds: [], shown: Array(13).fill('1ma') }, 20, 150)).toHaveLength(2);
  // An added kan is only as long as a pon, and its line is as high as two tiles that lie sideways.
  expect(linesOf({ melds: [added, pon], shown: null }, 21, 160)).toEqual([43]);
  expect(linesOf({ melds: [pon, pon, added], shown: null }, 21, 160)).toEqual([28, 43]);
});

test('an added kan in a second line takes no room from the clock, and its tiles can still be read', () => {
  const none = { melds: [], shown: null };
  const melds = (...types: Meld['type'][]) => ({ melds: types.map((type) => ({ type }) as Meld), shown: null });
  for (const [width, height] of [[667, 331], [740, 360], [844, 340], [844, 390], [915, 412]] as const) {
    const sizes = phoneSizes(width, height);
    const left = (open: ReturnType<typeof melds>) => layOut(sizes, { left: open, top: none, right: none }).left;
    const added = left(melds('chi', 'pon', 'kakan'));
    expect(sizes.x - sizes.side - SIDE_ROW - 11 - added.depth).toBeGreaterThanOrEqual(81.5);
    expect(added.tile).toBeGreaterThanOrEqual(16);
  }
});

test('buttons stand in as few rows as fit, and the lowest row has the most room', () => {
  expect(buttonRows([], 370, 240)).toEqual({ breaks: [], widths: [] });
  expect(buttonRows(['pon', 'pass'], 370, 240).breaks).toEqual([]);
  expect(buttonRows(['ron', 'chi', 'pon', 'kan', 'pass'], 370, 280).breaks).toEqual([2]);
  // Too wide for its row: the picture shrinks.
  const { widths } = buttonRows(['open-riichi'], 200, 100);
  expect(widths[0]).toBeCloseTo(200);
});
