/**
 * Standard yaku, fu, limits and payments. Every expected value is worked out by hand from the EMA rulebook (2025) and the
 * Wikipedia scoring table. Unless a row says otherwise, South wins from East. The seat wind is South, and in the
 * East-West round both 1z and 3z are round winds, so 4z has no value.
 */
import { describe, expect, test } from 'vitest';
import { meldFu } from '../../../src/engine/scoring/fu';
import type { Meld } from '../../../src/engine/scoring/types';
import type { TileId } from '../../../src/engine/tiles';
import { tokens } from '../../support/deal';
import { balances, settle, yakuIn, type Win } from '../../support/fixture';

const RON = { from: 0 } as const;
const child = (points: number) => [-points, points, 0, 0];

describe('one yaku at a time', () => {
  test.each<[string, Win, string[], han: number, fu: number, points: number]>([
    // Closed Ron 30 + closed wait 2 = 32 -> 40. 1 han 40 fu = 1,300.
    ['Riichi', { ...RON, hand: '123m789p456s44z35m', tile: '4m', riichi: 'riichi' }, ['riichi 1'], 1, 40, 1_300],
    // 20 + melded simple triplet 2 + closed wait 2 = 24 -> 30.
    ['All Simples', { ...RON, hand: '234m567p88s35s', melds: ['pon 333p'], tile: '4s' }, ['all-simples 1'], 1, 30, 1_000],
    // 30 + 2 -> 40.
    ['Pure Double Sequence', { ...RON, hand: '223344m789p44z35s', tile: '4s' }, ['pure-double-sequence 1'], 1, 40, 1_300],
    // Closed Ron 30, nothing else.
    ['Pinfu', { ...RON, hand: '123m789p456s99s34m', tile: '5m' }, ['pinfu 1'], 1, 30, 1_000],
    // 20 + melded honor triplet 4 + closed wait 2 = 26 -> 30.
    ['seat wind', { ...RON, hand: '234m567p99s35s', melds: ['pon 222z'], tile: '4s' }, ['seat-wind 1'], 1, 30, 1_000],
    ['East as a round wind', { ...RON, hand: '234m567p99s35s', melds: ['pon 111z'], tile: '4s' }, ['round-wind 1'], 1, 30, 1_000],
    ['West as a round wind', { ...RON, hand: '234m567p99s35s', melds: ['pon 333z'], tile: '4s' }, ['round-wind 1'], 1, 30, 1_000],
    ['Haku', { ...RON, hand: '234m567p99s35s', melds: ['pon 555z'], tile: '4s' }, ['white-dragon 1'], 1, 30, 1_000],
    ['Hatsu', { ...RON, hand: '234m567p99s35s', melds: ['pon 666z'], tile: '4s' }, ['green-dragon 1'], 1, 30, 1_000],
    ['Chun', { ...RON, hand: '234m567p99s35s', melds: ['pon 777z'], tile: '4s' }, ['red-dragon 1'], 1, 30, 1_000],
    // 20 + 4 + 4 + 2 = 30. Two round winds in one hand are two han: 2 han 30 fu = 2,000.
    ['both round winds', { ...RON, hand: '234m99s35s', melds: ['pon 111z', 'pon 333z'], tile: '4s' }, ['round-wind 1', 'round-wind 1'], 2, 30, 2_000],
    // 20 + 2 -> 30.
    ['Robbing a Kan', { ...RON, hand: '123m99s234p35s', melds: ['chi 789m'], tile: '4s', chankan: true }, ['robbing-a-kan 1'], 1, 30, 1_000],
    ['Under the River', { ...RON, hand: '123m99s234p35s', melds: ['chi 789m'], tile: '4s', lastTile: true }, ['last-discard 1'], 1, 30, 1_000],
    // 30 + 2 -> 40. 2 han 40 fu = 2,600. Open: 20 + 2 -> 30.
    ['Mixed Triple Sequence', { ...RON, hand: '234m234p99m789s24s', tile: '3s' }, ['mixed-triple-sequence 2'], 2, 40, 2_600],
    ['Mixed Triple Sequence, open', { ...RON, hand: '234m99m789s24s', melds: ['chi 234p'], tile: '3s' }, ['mixed-triple-sequence 1'], 1, 30, 1_000],
    ['Pure Straight', { ...RON, hand: '123s789s234p44z46s', tile: '5s' }, ['pure-straight 2'], 2, 40, 2_600],
    ['Pure Straight, open', { ...RON, hand: '789s234p44z46s', melds: ['chi 123s'], tile: '5s' }, ['pure-straight 1'], 1, 30, 1_000],
    // 30 + concealed honor triplet 8 + closed wait 2 = 40. Open: 20 + 4 + 2 = 26 -> 30.
    ['Half Outside Hand', { ...RON, hand: '123m789p444z99s13s', tile: '2s' }, ['half-outside-hand 2'], 2, 40, 2_600],
    ['Half Outside Hand, open', { ...RON, hand: '123m789p99s13s', melds: ['pon 444z'], tile: '2s' }, ['half-outside-hand 1'], 1, 30, 1_000],
    // The same with a terminal triplet. 3 han 40 fu = 5,200, 2 han 30 fu = 2,000.
    ['Full Outside Hand', { ...RON, hand: '123m789p999s11p13s', tile: '2s' }, ['full-outside-hand 3'], 3, 40, 5_200],
    ['Full Outside Hand, open', { ...RON, hand: '123m789p11p13s', melds: ['pon 999s'], tile: '2s' }, ['full-outside-hand 2'], 2, 30, 2_000],
    // 20 + 2 + 2 + concealed 222s 4 + 444z completed by Ron 4 = 32 -> 40.
    ['All Triplets', { ...RON, hand: '222s99s44z', melds: ['pon 333m', 'pon 777p'], tile: '4z' }, ['all-triplets 2'], 2, 40, 2_600],
    // 20 + 2 + 2 + 4 = 28 -> 30.
    ['Triple Triplet', { ...RON, hand: '333s99m56m', melds: ['pon 333m', 'pon 333p'], tile: '7m' }, ['triple-triplet 2'], 2, 30, 2_000],
    // 30 + 4 + 4 + 4 = 42 -> 50. 2 han 50 fu = 3,200.
    ['Three Concealed Triplets', { ...RON, hand: '222m444p666s99m78p', tile: '9p' }, ['three-concealed-triplets 2'], 2, 50, 3_200],
    // 20 + 8 + 8 + 8 = 44 -> 50.
    ['Three Kans', { ...RON, hand: '99m78p', melds: ['daiminkan 2222m', 'kakan 4444p', 'daiminkan 6666s'], tile: '9p' }, ['three-kans 2'], 2, 50, 3_200],
    // 20 + 4 + 4 + pair of dragons 2 = 30. 4 han 30 fu = 7,700: no rounding up to a mangan.
    ['Little Three Dragons', { ...RON, hand: '77z234m78p', melds: ['pon 555z', 'pon 666z'], tile: '9p' }, ['green-dragon 1', 'little-three-dragons 2', 'white-dragon 1'], 4, 30, 7_700],
    // 20 + 4 + 4 + concealed 999s 8 + 111s by Ron 4 = 40. 4 han 40 fu is a mangan.
    ['All Terminals and Honors', { ...RON, hand: '999s44z11s', melds: ['pon 111m', 'pon 999p'], tile: '1s' }, ['all-terminals-and-honors 2', 'all-triplets 2'], 4, 40, 8_000],
    ['Half Flush', { ...RON, hand: '123m567m789m44z35m', tile: '4m' }, ['half-flush 3'], 3, 40, 5_200],
    ['Half Flush, open', { ...RON, hand: '123m567m44z35m', melds: ['chi 789m'], tile: '4m' }, ['half-flush 2'], 2, 30, 2_000],
    // 6 han is a haneman, 5 han a mangan.
    ['Full Flush', { ...RON, hand: '123m567m789m22m35m', tile: '4m' }, ['full-flush 6'], 6, 40, 12_000],
    ['Full Flush, open', { ...RON, hand: '123m567m22m35m', melds: ['chi 789m'], tile: '4m' }, ['full-flush 5'], 5, 30, 8_000],
    // Always 25 fu, also with a pair of dragons. 4 han 25 fu = 6,400.
    ['Seven Pairs', { ...RON, hand: '77z33m44p66p22s88s4s', tile: '4s' }, ['seven-pairs 2'], 2, 25, 1_600],
    ['Seven Pairs of terminals', { ...RON, hand: '1199m1199p11s44z2z', tile: '2z' }, ['all-terminals-and-honors 2', 'seven-pairs 2'], 4, 25, 6_400],
  ])('%s', (_, win, yaku, han, fu, points) => {
    expect(settle(win)).toMatchObject({ yaku, dora: [], han, fu, points: child(points), chips: [0, 0, 0, 0] });
  });

  test('a wind without value, or no yaku at all, cannot win', () => {
    expect(settle({ ...RON, hand: '234m567p99s35s', melds: ['pon 444z'], tile: '4s' })).toBeNull();
    // In the South-North round 4z has value and 1z has none.
    expect(yakuIn({ ...RON, hand: '234m567p99s35s', melds: ['pon 444z'], tile: '4s', round: 1 })).toEqual(['round-wind 1']);
    expect(settle({ ...RON, hand: '234m567p99s35s', melds: ['pon 111z'], tile: '4s', round: 1 })).toBeNull();
    // Dora alone are no yaku.
    expect(settle({ ...RON, hand: '234m567p99s35s', melds: ['pon 444z'], tile: '4s', dora: '8s' })).toBeNull();
  });

  test('a wind that is seat and round wind counts twice', () => {
    // East: 2 han 30 fu = 2,900 as the dealer. West: 2,000.
    const east: Win = { hand: '234m567p99s35s', melds: ['pon 111z'], tile: '4s', seat: 0, from: 1 };
    expect(settle(east)).toMatchObject({ yaku: ['round-wind 1', 'seat-wind 1'], points: [2_900, -2_900, 0, 0] });
    const west: Win = { hand: '234m567p99s35s', melds: ['pon 333z'], tile: '4s', seat: 2, from: 1 };
    expect(settle(west)).toMatchObject({ yaku: ['round-wind 1', 'seat-wind 1'], points: [0, -2_000, 2_000, 0] });
  });

  test('yaku from how the hand was won, by Tsumo', () => {
    // 20 + melded kan of simples 8 + closed wait 2 + Tsumo 2 = 32 -> 40. 1 han 40 fu = 400 / 700.
    const kan: Win = { hand: '123m99s234p35s', melds: ['daiminkan 8888m'], tile: '4s', rinshan: true };
    expect(settle(kan)).toMatchObject({ yaku: ['after-a-kan 1'], fu: 40, points: [-700, 1_500, -400, -400] });
    // 20 + 2 + 2 = 24 -> 30: 300 / 500.
    const last: Win = { hand: '123m99s234p35s', melds: ['chi 789m'], tile: '4s', lastTile: true };
    expect(settle(last)).toMatchObject({ yaku: ['last-draw 1'], fu: 30, points: [-500, 1_100, -300, -300] });
  });

  test('a first-turn riichi is worth 2 han, and ippatsu 1 han and a chip', () => {
    const win: Win = { ...RON, hand: '123m789p456s44z35m', tile: '4m', riichi: 'riichi', double: true, ippatsu: true };
    // 3 han 40 fu = 5,200.
    expect(settle(win)).toMatchObject({
      yaku: ['double-riichi 1', 'ippatsu 1', 'riichi 1'],
      points: child(5_200),
      chips: [-1, 1, 0, 0],
    });
  });
});

describe('closed and open kans', () => {
  test('a closed kan is worth twice the fu of an open one, whether that was called or added to a pon', () => {
    const fu = (type: Meld['type'], text: string) => meldFu({ type, tiles: tokens(text) as TileId[], called: null, from: null });
    for (const open of ['daiminkan', 'kakan'] as const) {
      expect([fu(open, '2ma2mb2mc2md'), fu(open, '9pa9pb9pc9pd'), fu(open, '1za1zb1zc1zd')]).toEqual([8, 16, 16]);
    }
    expect([fu('ankan', '2ma2mb2mc2md'), fu('ankan', '9pa9pb9pc9pd'), fu('ankan', '1za1zb1zc1zd')]).toEqual([16, 32, 32]);
    // Triplets, for comparison: an open one of simples has 2, and a chi nothing.
    expect([fu('pon', '2ma2mb2mc'), fu('chi', '2ma3ma4ma')]).toEqual([2, 0]);
  });

  test('the same tiles pay more with a closed kan', () => {
    const win = (kan: string): Win => ({ ...RON, hand: '123m99s234p35s', melds: [kan], tile: '4s', chankan: true });
    // Open: 20 + 16 + closed wait 2 = 38 -> 40 fu, 1 han = 1,300.
    expect(settle(win('daiminkan 1111p'))).toMatchObject({ fu: 40, points: child(1_300) });
    // Closed: 20 + 32 + 2 + closed Ron 10 = 64 -> 70 fu, 1 han = 2,300.
    expect(settle(win('ankan 1111p'))).toMatchObject({ fu: 70, points: child(2_300) });
  });
});

describe('the scoring examples of the EMA rulebook (section 4.3)', () => {
  const both = (win: Win) => [settle(win)!.points, settle({ ...win, seat: 0, from: win.from === undefined ? undefined : 1 })!.points];

  test('1: a mangan by Tsumo', () => {
    // Riichi, Tsumo, Pinfu, Pure Straight 2 = 5 han.
    expect(both({ hand: '33p123p123s456s78s', tile: '9s', riichi: 'riichi' })).toEqual([
      [-4_000, 8_000, -2_000, -2_000],
      [12_000, -4_000, -4_000, -4_000],
    ]);
  });
  test('2: 4 han 30 fu by Ron, here without rounding up to a mangan', () => {
    expect(both({ ...RON, hand: '33p123p123s456s78s', tile: '9s', riichi: 'riichi' })).toEqual([
      child(7_700),
      [11_600, -11_600, 0, 0],
    ]);
  });
  test('3: an open hand without fu has 30', () => {
    // Pure Straight 1 and one dora, the 7s.
    const win: Win = { ...RON, hand: '33p123s123s78s', melds: ['chi 456s'], tile: '9s', dora: '6s' };
    expect(settle(win)).toMatchObject({ han: 2, fu: 30, dora: ['dora 1'] });
    expect(both(win)).toEqual([child(2_000), [2_900, -2_900, 0, 0]]);
  });
  test('4 and 5: four triplets by Tsumo and by Ron', () => {
    const hand = '333m444p666s77s88s';
    expect(settle({ hand, tile: '8s' })).toMatchObject({ yaku: ['four-concealed-triplets yakuman'], chips: [-5, 15, -5, -5] });
    expect(both({ hand, tile: '8s' })).toEqual([
      [-16_000, 32_000, -8_000, -8_000],
      [48_000, -16_000, -16_000, -16_000],
    ]);
    // Three Concealed Triplets 2, All Triplets 2, All Simples 1, and three dora = 8 han.
    const ron: Win = { ...RON, hand, tile: '8s', dora: '3p' };
    expect(settle(ron)).toMatchObject({ han: 8, limit: 'baiman', chips: [0, 0, 0, 0] });
    expect(both(ron)).toEqual([child(16_000), [24_000, -24_000, 0, 0]]);
  });
  test('6: Seven Pairs with Riichi, Ippatsu, Tsumo and All Simples', () => {
    const win: Win = { hand: '22m33m44p66p77s88s4s', tile: '4s', riichi: 'riichi', ippatsu: true };
    expect(balances(win)).toEqual({ points: [-6_000, 12_000, -3_000, -3_000], chips: [-1, 3, -1, -1] });
  });
  test('7: Seven Pairs alone', () => {
    expect(both({ ...RON, hand: '77z33m44p66p22s88s4s', tile: '4s' })).toEqual([child(1_600), [2_400, -2_400, 0, 0]]);
  });
  test('8: Twice Pure Double Sequence beats Seven Pairs', () => {
    // 3 + Tsumo 1 = 4 han. 20 + Tsumo 2 + dragons 2 + pair wait 2 = 26 -> 30. 4 han 30 fu = 2,000 / 3,900.
    const win: Win = { hand: '223344p112233s7z', tile: '7z' };
    expect(settle(win)).toMatchObject({ yaku: ['tsumo 1', 'twice-pure-double-sequence 3'], fu: 30 });
    expect(settle(win)!.points).toEqual([-3_900, 7_900, -2_000, -2_000]);
  });
  test('9: Half Flush with winds', () => {
    // Half Flush 2, seat East 1, round East 1, Half Outside 1, one dora. Here West is a round wind as well: 7 han.
    const win: Win = { hand: '11s123s789s33z', melds: ['pon 111z@1'], tile: '3z', seat: 0, from: 1, dora: '6s' };
    expect(settle(win)).toMatchObject({ han: 7, limit: 'haneman', points: [18_000, -18_000, 0, 0] });
  });
});

describe('fu', () => {
  test('Pinfu by Tsumo has 20 fu', () => {
    // 2 han 20 fu = 400 / 700.
    const win: Win = { hand: '234m678m345p99s67s', tile: '8s' };
    expect(settle(win)).toMatchObject({ yaku: ['pinfu 1', 'tsumo 1'], fu: 20, points: [-700, 1_500, -400, -400] });
  });

  test('a pair that is seat and round wind has 4 fu', () => {
    // 30 + concealed 999m 8 + 4 = 42 -> 50. With 2 fu it would be 40. 1 han 50 fu = 2,400 for the dealer.
    const east: Win = { hand: '999m11z234p567s56p', tile: '7p', riichi: 'riichi', seat: 0, from: 1 };
    expect(settle(east)).toMatchObject({ yaku: ['riichi 1'], fu: 50, points: [2_400, -2_400, 0, 0] });
    // For South it is a round wind only: 40 fu = 1,300.
    expect(settle({ ...east, seat: 1, from: 0 })).toMatchObject({ fu: 40, points: child(1_300) });
  });

  test('110 fu, the example from Wikipedia', () => {
    // 20 + 10 + 32 + 32 + Haku by Ron 4 + double wind pair 4 = 102 -> 110. 1 han 110 fu = 5,300 for the dealer.
    const win: Win = { hand: '345p11z55z', melds: ['ankan 1111m', 'ankan 1111s'], tile: '5z', seat: 0, from: 1 };
    expect(settle(win)).toMatchObject({ yaku: ['white-dragon 1'], fu: 110, points: [5_300, -5_300, 0, 0] });
  });

  test('an edge wait has 2 fu', () => {
    // 30 + 2 = 32 -> 40 fu = 1,300 for 789s completed by the 7s, and for 123s completed by the 3s.
    const high: Win = { ...RON, hand: '123m456p234m44z89s', tile: '7s', riichi: 'riichi' };
    expect(settle(high)).toMatchObject({ yaku: ['riichi 1'], fu: 40, points: child(1_300) });
    expect(settle({ ...high, hand: '123m456p234m44z12s', tile: '3s' })).toMatchObject({ yaku: ['riichi 1'], fu: 40 });
    // The other end of 78s is two-sided: Pinfu, 30 fu, 2 han = 2,000.
    expect(settle({ ...high, hand: '123m456p234m44z78s', tile: '9s' })).toMatchObject({ fu: 30, points: child(2_000) });
  });

  test('the winning tile goes where it pays most', () => {
    // The rulebook's case (4.1.1): 56789s + 7s is 567s with a two-sided wait or 789s with an edge wait.
    // Riichi 1 and Pinfu 1 with 30 fu = 2,000 beat Riichi 1 with 40 fu = 1,300.
    const win: Win = { ...RON, hand: '123m456p99m56789s', tile: '7s', riichi: 'riichi' };
    expect(settle(win)).toMatchObject({ yaku: ['pinfu 1', 'riichi 1'], fu: 30, points: child(2_000) });
  });
});

describe('limits', () => {
  /** Riichi with 40 fu. The indicator 3z adds two dora (the pair of 4z), 1m adds one. */
  const withDora = (dora: number, more: Partial<Win> = {}): Win => ({
    ...RON,
    hand: '123m789p456s44z35m',
    tile: '4m',
    riichi: 'riichi',
    dora: '3z'.repeat(Math.floor(dora / 2)) + '1m'.repeat(dora % 2),
    ...more,
  });

  test.each([
    [1, 1_300, null],
    [2, 2_600, null],
    [3, 5_200, null],
    [4, 8_000, 'mangan'],
    [5, 8_000, 'mangan'],
    [6, 12_000, 'haneman'],
    [7, 12_000, 'haneman'],
    [8, 16_000, 'baiman'],
    [10, 16_000, 'baiman'],
    [11, 24_000, 'sanbaiman'],
    [12, 24_000, 'sanbaiman'],
    [13, 32_000, 'yonbaiman'],
    [20, 32_000, 'yonbaiman'],
  ])('%i han', (han, points, limit) => {
    expect(settle(withDora(han - 1))).toMatchObject({ han, limit, points: child(points), chips: [0, 0, 0, 0] });
    const dealer = settle(withDora(han - 1, { seat: 0, from: 2 }))!.points;
    // 1.5 times as much, rounded up to 100: 1,950 -> 2,000 and 3,900 and 7,800 -> 7,700 (40 fu x 32 x 6 = 7,680).
    const expected = { 1_300: 2_000, 2_600: 3_900, 5_200: 7_700 }[points] ?? points * 1.5;
    expect(dealer).toEqual([expected, 0, -expected, 0]);
  });
});

describe('yakuman', () => {
  const one = (id: string, win: Win): [string, Win] => [id, win];
  test.each([
    one('thirteen-orphans', { hand: '19m19p19s1234567z', tile: '1m' }),
    one('nine-gates', { hand: '1112345678999m', tile: '5m' }),
    one('four-concealed-triplets', { hand: '222m444p666s999s4z', tile: '4z' }),
    one('big-three-dragons', { hand: '555666777z23m99p', tile: '4m' }),
    one('little-four-winds', { hand: '11122233344z23m', tile: '4m' }),
    one('big-four-winds', { hand: '33344z99p', melds: ['pon 111z', 'pon 222z'], tile: '4z' }),
    one('all-honors', { hand: '5556677z', melds: ['pon 111z', 'pon 333z'], tile: '6z' }),
    one('all-terminals', { hand: '111p99p11s', melds: ['pon 111m', 'pon 999m'], tile: '1s' }),
    one('all-green', { hand: '223344666s88s66z', tile: '6z' }),
    one('four-kans', { hand: '9m', melds: ['ankan 2222m', 'daiminkan 4444p', 'kakan 6666s', 'ankan 8888s'], tile: '9m' }),
  ])('%s: 32,000 and 10 chips by Ron, 48,000 for the dealer', (id, win) => {
    expect(settle({ ...win, from: 0 })).toMatchObject({
      yaku: [`${id} yakuman`],
      han: 0,
      limit: 'yakuman',
      points: child(32_000),
      chips: [-10, 10, 0, 0],
    });
    expect(balances({ ...win, seat: 0, from: 3 })).toEqual({ points: [48_000, 0, 0, -48_000], chips: [10, 0, 0, -10] });
  });

  test('a win with the first draw: Heavenly for the dealer, Earthly for the others', () => {
    const win: Win = { hand: '123m789p456s44z35m', tile: '4m', firstTurn: true };
    expect(settle(win)).toMatchObject({
      yaku: ['earthly-hand yakuman'],
      points: [-16_000, 32_000, -8_000, -8_000],
      chips: [-5, 15, -5, -5],
    });
    expect(settle({ ...win, seat: 0 })).toMatchObject({
      yaku: ['heavenly-hand yakuman'],
      points: [48_000, -16_000, -16_000, -16_000],
      chips: [15, -5, -5, -5],
    });
  });

  test('different yakuman add up, in points and in chips', () => {
    // 111z 222z 333z 44z 555z: Little Four Winds and All Honors.
    const win: Win = { ...RON, hand: '33344z55z', melds: ['pon 111z', 'pon 222z'], tile: '5z' };
    expect(settle(win)).toMatchObject({
      yaku: ['all-honors yakuman', 'little-four-winds yakuman'],
      points: child(64_000),
      chips: [-20, 20, 0, 0],
    });
  });

  test('a pair wait, a nine-sided wait or a thirteen-sided wait do not double', () => {
    expect(balances({ ...RON, hand: '19m19p19s1234567z', tile: '7z' })!.points).toEqual(child(32_000));
  });

  test('without all concealed triplets, or with a called set, there is no yakuman', () => {
    // The last triplet is completed by Ron.
    expect(yakuIn({ ...RON, hand: '222m444p666s99s44z', tile: '4z' })).toEqual(['all-triplets 2', 'three-concealed-triplets 2']);
    // 1112345678999m with 111m called is a Full Flush with a straight.
    const open: Win = { ...RON, hand: '2345678999m', melds: ['pon 111m'], tile: '5m' };
    expect(yakuIn(open)).toEqual(['full-flush 5']);
  });
});
