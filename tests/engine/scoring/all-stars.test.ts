/**
 * All Stars. South wins from East by Ron unless a row says otherwise. Each tile is written with its exact copy: `r` red,
 * `g` gold, `x` prismatic.
 */
import { describe, expect, test } from 'vitest';
import { RULES } from '../../../src/engine/scoring/config';
import { balances, settle, wildsIn, yakuIn, type Win } from '../../support/fixture';

const RON = { from: 0 } as const;
const child = (points: number, chips: number) => ({ points: [-points, points, 0, 0], chips: [0 - chips, chips, 0, 0] });

describe('one color of one number: 1 han', () => {
  // Closed: 30 + closed wait 2 = 32 -> 40 fu. All Stars 1 and three red dora = 4 han 40 fu, a mangan. 3 chips.
  test.each([
    ['red threes', '12m3mr3pr45p789s3sr3s46m', '5m'],
    ['red fives', '5mr67m5pr67p789s5sr5s24m', '3m'],
  ])('%s in a closed hand', (_, hand, tile) => {
    expect(settle({ ...RON, hand, tile })).toMatchObject({
      yaku: ['all-stars 1'],
      dora: ['red 3'],
      han: 4,
      fu: 40,
      ...child(8_000, 3),
    });
  });

  // Open: 20 + 2 -> 30 fu. All Stars 1 and three gold dora = 4 han 30 fu = 7,700. 3 chips.
  test.each<[string, Win]>([
    ['gold fives', { ...RON, melds: ['chi 5mg67m'], hand: '5pg67p5sg5s789s46m', tile: '5m' }],
    ['gold sevens', { ...RON, melds: ['chi 7mg89m'], hand: '56p7pg7sg7s123s46m', tile: '5m' }],
  ])('%s in an open hand', (_, win) => {
    expect(settle(win)).toMatchObject({
      yaku: ['all-stars 1'],
      dora: ['gold 3'],
      han: 4,
      fu: 30,
      ...child(7_700, 3),
    });
  });

  test('Open Riichi leaves the hand closed as well', () => {
    // Open Riichi 2, All Stars 1, red 3 = 6 han, a haneman. 3 chips.
    const win: Win = { ...RON, hand: '5mr67m5pr67p789s5sr5s24m', tile: '3m', riichi: 'open', discarderInRiichi: true };
    expect(settle(win)).toMatchObject({ yaku: ['all-stars 1', 'open-riichi 2'], dora: ['red 3'], ...child(12_000, 3) });
  });

  test('a closed kan leaves the hand closed, so red counts and gold does not', () => {
    // 30 + closed kan of terminals 32 + pair wait 2 = 64 -> 70 fu. 4 han is a mangan. 3 chips.
    const red: Win = { ...RON, melds: ['ankan 9999m'], hand: '3mr45m3pr45p3sr123s', tile: '3s' };
    expect(settle(red)).toMatchObject({ yaku: ['all-stars 1'], fu: 70, ...child(8_000, 3) });
    const gold: Win = { ...RON, melds: ['ankan 9999m'], hand: '5mg67m5pg67p123s5sg', tile: '5s' };
    expect(settle(gold)).toBeNull();
  });
});

describe('all six numbered tiles: 3 han, and only the highest tier', () => {
  test('red threes and fives in a closed hand', () => {
    // Big All Stars 3, Mixed Triple Sequence 2, red dora 6 = 11 han, a sanbaiman. 6 chips. (13 han with every tier.)
    const win: Win = { ...RON, hand: '3mr4m5mr3pr4p5pr3sr4s5sr789m9p', tile: '9p' };
    expect(settle(win)).toMatchObject({
      yaku: ['big-all-stars 3', 'mixed-triple-sequence 2'],
      dora: ['red 6'],
      han: 11,
      ...child(24_000, 6),
    });
  });

  test('gold fives and sevens in an open hand', () => {
    // Big All Stars 3, Mixed Triple Sequence 1, gold dora 6 = 10 han, a baiman. 6 chips. (12 han with every tier.)
    const win: Win = { ...RON, melds: ['chi 5mg6m7mg'], hand: '5pg6p7pg5sg6s7sg123m9p', tile: '9p' };
    expect(settle(win)).toMatchObject({
      yaku: ['big-all-stars 3', 'mixed-triple-sequence 1'],
      dora: ['gold 6'],
      han: 10,
      ...child(16_000, 6),
    });
    expect(RULES.allStars.highestTierOnly).toBe(true);
  });

  test('two complete colors in the wrong state count for nothing', () => {
    // All six red tiles are held, but the Haku was called. 20 + 4 + pair wait 2 = 26 -> 30 fu.
    const win: Win = { ...RON, melds: ['pon 5z5z5z'], hand: '3mr4m5mr3pr4p5pr3sr4s5sr9p', tile: '9p' };
    // Mixed Triple Sequence 1 and Haku 1 = 2 han 30 fu = 2,000. No red dora, no chips.
    expect(settle(win)).toMatchObject({
      yaku: ['mixed-triple-sequence 1', 'white-dragon 1'],
      dora: [],
      ...child(2_000, 0),
    });
  });
});

describe('all eight tiles: a yakuman', () => {
  const RED = '3mr4m5mr3pr4p5pr3sr4s5sr';

  test('red in a closed hand', () => {
    // 10 chips for the yakuman and 8 for the red tiles.
    const win: Win = { ...RON, hand: `${RED}5zr5z7zr7z`, tile: '5z' };
    expect(settle(win)).toMatchObject({ yaku: ['yakuman-all-stars yakuman'], ...child(32_000, 18) });
    // By Tsumo 8,000 / 16,000, and 5 + 8 chips from each.
    const { from, ...tsumo } = win;
    expect(balances(tsumo)).toEqual({ points: [-16_000, 32_000, -8_000, -8_000], chips: [-13, 39, -13, -13] });
  });

  test('gold in an open hand', () => {
    const win: Win = { ...RON, melds: ['chi 5mg6m7mg'], hand: '5pg6p7pg5sg6s7sg4zg4z6zg6z', tile: '4z' };
    expect(settle(win)).toMatchObject({ yaku: ['yakuman-all-stars yakuman'], ...child(32_000, 18) });
  });

  test('red tiles keep their identity while they stand for something else', () => {
    // The Aka Chun is a 5m and Shiro Pocchi, drawn last, is a 9p. All eight red tiles are still in the hand.
    const win: Win = { hand: `${RED}7zr67m9p`, tile: '5zr' };
    expect(wildsIn(win)).toEqual(['7zr=5m', '5zr=9p']);
    expect(yakuIn(win)).toEqual(['yakuman-all-stars yakuman']);
    expect(balances(win)).toEqual({ points: [-16_000, 32_000, -8_000, -8_000], chips: [-13, 39, -13, -13] });
  });

  test('seven of the eight are only Big All Stars', () => {
    // The ordinary Chun replaces the Aka Chun. Big All Stars 3, Mixed Triple 2, Haku 1, red 7 = 13 han, a yonbaiman.
    const win: Win = { ...RON, hand: `${RED}5zr5z7z7z`, tile: '5z' };
    expect(settle(win)).toMatchObject({ yaku: ['big-all-stars 3', 'mixed-triple-sequence 2', 'white-dragon 1'], han: 13 });
    expect(balances(win)).toEqual(child(32_000, 7));
  });
});

describe('what does not count', () => {
  test('gold tiles in a closed hand', () => {
    // Riichi alone: 1 han 40 fu.
    const win: Win = { ...RON, hand: '5mg67m5pg67p789s5sg5s24m', tile: '3m', riichi: 'riichi' };
    expect(settle(win)).toMatchObject({ yaku: ['riichi 1'], dora: [], ...child(1_300, 0) });
  });

  test('three red tiles in an open hand, even if all of them are concealed', () => {
    // Haku 1: 20 + 4 + pair wait 2 = 26 -> 30 fu.
    const win: Win = { ...RON, melds: ['pon 5z5z5z'], hand: '3mr45m3pr45p789s3sr', tile: '3s' };
    expect(settle(win)).toMatchObject({ yaku: ['white-dragon 1'], dora: [], ...child(1_000, 0) });
    // The same with the red fives, and without the Haku there is no yaku at all.
    const fives = '5mr67m5pr67p789s5sr';
    expect(settle({ ...RON, melds: ['pon 5z5z5z'], hand: fives, tile: '5s' })).toMatchObject({
      yaku: ['white-dragon 1'],
      dora: [],
      ...child(1_000, 0),
    });
    expect(settle({ ...RON, melds: ['chi 123m'], hand: fives, tile: '5s' })).toBeNull();
  });

  test('a mixture of red and gold', () => {
    // Riichi 1 and two red dora = 3 han 40 fu = 5,200. 2 chips.
    const win: Win = { ...RON, hand: '5mr67m5pr67p789s5sg5s24m', tile: '3m', riichi: 'riichi' };
    expect(settle(win)).toMatchObject({ yaku: ['riichi 1'], dora: ['red 2'], ...child(5_200, 2) });
  });

  test('the Prismatic 5p in place of a red or a gold five', () => {
    // Closed: Riichi 1, red 2 and prismatic 1 = 4 han 40 fu, a mangan. 3 chips.
    const closed: Win = { ...RON, hand: '5mr67m5px67p789s5sr5s24m', tile: '3m', riichi: 'riichi' };
    expect(settle(closed)).toMatchObject({ yaku: ['riichi 1'], dora: ['prismatic 1', 'red 2'], ...child(8_000, 3) });
    // Open: Haku 1 and gold 2 = 3 han. 20 + 4 + 2 -> 30 fu = 3,900. 2 chips.
    const open: Win = { ...RON, melds: ['pon 5z5z5z'], hand: '5mg67m5px67p789s5sg', tile: '5s' };
    expect(settle(open)).toMatchObject({ yaku: ['white-dragon 1'], dora: ['gold 2'], ...child(3_900, 2) });
  });

  test('an Aka Chun that stands for the missing red five', () => {
    // It is the pair of 5s. Riichi 1, and three red tiles (5m, 5p, Aka Chun) = 4 han 40 fu, a mangan. 3 chips.
    const win: Win = { ...RON, hand: '5mr67m5pr67p789s7zr5s24m', tile: '3m', riichi: 'riichi' };
    expect(wildsIn(win)).toEqual(['7zr=5s']);
    expect(settle(win)).toMatchObject({ yaku: ['riichi 1'], dora: ['red 3'], ...child(8_000, 3) });
  });

  test('a Golden Hatsu that stands for the missing gold five', () => {
    const missing: Win = { melds: ['chi 5mg67m'], hand: '5pg67p456m789s5s', tile: '6zg' };
    expect(settle(missing)).toBeNull();
    // Haku 1 and three gold tiles = 4 han. 20 + 4 + pair wait 2 + Tsumo 2 = 28 -> 30 fu = 2,000 / 3,900. 3 chips each.
    const win: Win = { ...missing, melds: ['chi 5mg67m', 'pon 5z5z5z'], hand: '5pg67p456m5s' };
    expect(wildsIn(win)).toEqual(['6zg=5s']);
    expect(settle(win)).toMatchObject({
      yaku: ['white-dragon 1'],
      dora: ['gold 3'],
      points: [-3_900, 7_900, -2_000, -2_000],
      chips: [-3, 9, -3, -3],
    });
  });
});
