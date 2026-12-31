import { expect, test } from 'vitest';
import { buttonRows, fit, linesOf, phoneSizes, riverTile } from '../../src/client/table/phone';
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
  // An added kan is as long as an open one.
  for (const type of ['daiminkan', 'kakan'] as const) expect(linesOf({ melds: [{ type } as Meld, pon], shown: null }, 20, 160)).toBe(2);
  expect(linesOf({ melds: [], shown: null }, 20, 150)).toBe(0);
  expect(linesOf({ melds: [pon, pon], shown: null }, 20, 150)).toBe(1);
  expect(linesOf({ melds: [pon, pon, pon], shown: null }, 20, 150)).toBe(2);
  expect(linesOf({ melds: [], shown: Array(13).fill('1ma') }, 20, 150)).toBe(2);
});

test('buttons stand in as few rows as fit, and the lowest row has the most room', () => {
  expect(buttonRows([], 370, 240)).toEqual({ breaks: [], widths: [] });
  expect(buttonRows(['pon', 'pass'], 370, 240).breaks).toEqual([]);
  expect(buttonRows(['ron', 'chi', 'pon', 'kan', 'pass'], 370, 280).breaks).toEqual([2]);
  // Too wide for its row: the picture shrinks.
  const { widths } = buttonRows(['open-riichi'], 200, 100);
  expect(widths[0]).toBeCloseTo(200);
});
