/** The other Akakin rules. South wins unless a row says otherwise. */
import { describe, expect, test } from 'vitest';
import { RULES, YAKU_HAN } from '../../../src/engine/scoring/config';
import { balances, settle, yakuIn, type Win } from '../../support/fixture';

const RON = { from: 0 } as const;
const child = (points: number, chips: number) => ({ points: [-points, points, 0, 0], chips: [0 - chips, chips, 0, 0] });

describe('the optional local yaku are off', () => {
  test('Sanrenko: three triplets in a row', () => {
    expect(settle({ ...RON, melds: ['pon 222p', 'pon 333p'], hand: '444p99m56s', tile: '7s' })).toBeNull();
    // Closed, the three triplets count as concealed triplets, and nothing is added for their order.
    expect(yakuIn({ ...RON, hand: '222333444p99m56s', tile: '7s', riichi: 'riichi' })).toEqual(['riichi 1', 'three-concealed-triplets 2']);
  });
  test('Uumensai: all three suits, winds and dragons', () => {
    const win: Win = { ...RON, melds: ['chi 123m', 'pon 444z'], hand: '456p78s5z5z', tile: '9s' };
    expect(settle(win)).toBeNull();
  });
  test('Shiiaru Raotai: four called sets and a pair wait', () => {
    const melds = ['chi 123m', 'chi 456p', 'pon 999s', 'chi 345s'];
    expect(settle({ ...RON, melds, hand: '4z', tile: '4z' })).toBeNull();
    expect(settle({ melds: ['chi 123m', 'chi 456p', 'ankan 9999s', 'chi 345s'], hand: '4z', tile: '4z' })).toBeNull();
  });
  test('Daichisei: seven pairs of honors are All Honors once, not a double yakuman', () => {
    const win: Win = { ...RON, hand: '1122334455667z', tile: '7z' };
    expect(settle(win)).toMatchObject({ yaku: ['all-honors yakuman'], ...child(32_000, 10) });
  });
  test('none of them has a value in the configuration', () => {
    const names = [...Object.keys(YAKU_HAN), ...Object.keys(RULES)].join(' ').toLowerCase();
    expect(names).not.toMatch(/sanrenko|uumensai|raotai|shiiaru|daichisei/);
  });
});

describe('the Prismatic 5p', () => {
  test('is a red dora with a chip in a closed hand, and no yaku there', () => {
    // Riichi 1 and one dora = 2 han 40 fu = 2,600.
    const win: Win = { ...RON, hand: '5px67p123m789s99s24m', tile: '3m', riichi: 'riichi' };
    expect(settle(win)).toMatchObject({ yaku: ['riichi 1'], dora: ['prismatic 1'], ...child(2_600, 1) });
    expect(settle({ ...win, riichi: undefined })).toBeNull();
  });

  test('is the yaku of an open hand that has no other, worth 1 han and no chip', () => {
    // 20 + closed wait 2 = 22 -> 30 fu. 1 han = 1,000.
    const win: Win = { ...RON, melds: ['chi 123m'], hand: '5px67p789s99s24m', tile: '3m' };
    expect(settle(win)).toMatchObject({ yaku: ['prismatic-5p 1'], dora: [], ...child(1_000, 0) });
    // It may be in a called set. Dora are no yaku, so a gold tile next to it does not take the yaku away.
    // 2 han 30 fu = 2,000 and one chip for the gold 7p.
    const gold: Win = { ...win, melds: ['chi 5px6p7pg'], hand: '123m789s99s24m' };
    expect(settle(gold)).toMatchObject({ yaku: ['prismatic-5p 1'], dora: ['gold 1'], ...child(2_000, 1) });
  });

  test('counts for nothing in an open hand with another yaku', () => {
    // Haku 1: 20 + 4 + 2 = 26 -> 30 fu.
    const haku: Win = { ...RON, melds: ['pon 5z5z5z'], hand: '5px67p99s789s24m', tile: '3m' };
    expect(settle(haku)).toMatchObject({ yaku: ['white-dragon 1'], dora: [], ...child(1_000, 0) });
    // All Stars is another yaku as well: All Stars 1 and gold 3 = 4 han 30 fu = 7,700.
    const stars: Win = { ...RON, melds: ['chi 7mg8m9m'], hand: '5px6p7pg789s7sg7s24m', tile: '3m' };
    expect(settle(stars)).toMatchObject({ yaku: ['all-stars 1'], dora: ['gold 3'], ...child(7_700, 3) });
  });
});

describe('Kansai Chiitoi', () => {
  test('four equal tiles are two pairs', () => {
    // Seven Pairs 2 and All Simples 1 = 3 han 25 fu = 3,200, for the dealer 4,800.
    const win: Win = { ...RON, hand: '2222m33p44p66p88p8s', tile: '8s' };
    expect(settle(win)).toMatchObject({ yaku: ['all-simples 1', 'seven-pairs 2'], fu: 25, ...child(3_200, 0) });
    expect(settle({ ...win, seat: 0, from: 1 })!.points).toEqual([4_800, -4_800, 0, 0]);
    // The winning tile may be the fourth copy.
    expect(balances({ ...win, hand: '222m33p44p66p88p8s8s', tile: '2m' })).toEqual(child(3_200, 0));
  });
  test('by Tsumo it pays 25 fu as well', () => {
    // Seven Pairs 2 and Tsumo 1 = 3 han 25 fu = 800 / 1,600.
    const win: Win = { hand: '2222m33p44p66p88p9s', tile: '9s' };
    expect(balances(win)).toEqual({ points: [-1_600, 3_200, -800, -800], chips: [0, 0, 0, 0] });
  });
});

describe('Ryuuiisou', () => {
  test('may use the red 3s, which is still a red tile', () => {
    // 10 chips and 1 for the red 3s, in a closed hand.
    const win: Win = { ...RON, hand: '2s3sr4s234s666s88s6z6z', tile: '6z' };
    expect(settle(win)).toMatchObject({ yaku: ['all-green yakuman'], ...child(32_000, 11) });
  });
  test('may use the Golden Hatsu, which is still a gold tile', () => {
    // 10 chips and 1 for the Golden Hatsu, in an open hand. The red 3s has no chip there.
    const win: Win = { ...RON, melds: ['pon 6zg6z6z'], hand: '2s3sr4s666s88s23s', tile: '4s' };
    expect(settle(win)).toMatchObject({ yaku: ['all-green yakuman'], ...child(32_000, 11) });
  });
  test('may be seven pairs, with four equal tiles as two of them', () => {
    expect(yakuIn({ ...RON, hand: '2222s334466s88s6z', tile: '6z' })).toEqual(['all-green yakuman']);
  });
  test('any other tile spoils it, and a hand without a Hatsu is fine', () => {
    expect(yakuIn({ ...RON, hand: '234s234s666s5s5s6z6z', tile: '6z' })).toEqual(['green-dragon 1', 'half-flush 3', 'pure-double-sequence 1']);
    expect(yakuIn({ ...RON, hand: '234s234s666s888s4s', tile: '4s' })).toEqual(['all-green yakuman']);
  });
});

describe('a yakuman and a kazoe hand', () => {
  /**
   * 123m 567m 789m 22m 34m + 5m. Riichi 1, Ippatsu 1, Pinfu 1, Full Flush 6, red 5m 1, and with the indicator 1m three
   * dora = 13 han.
   */
  const KAZOE: Win = { ...RON, hand: '123m5mr67m789m22m34m', tile: '5m', riichi: 'riichi', ippatsu: true, dora: '1m' };
  /** 12 han without the red five. */
  const ONE_LESS: Win = { ...KAZOE, hand: '123m567m789m22m34m', tile: '5m' };
  const YAKUMAN: Win = { ...RON, hand: '222m444p666s999s4z', tile: '4z' };

  test('pay the same points, but only the yakuman pays its chips', () => {
    // Kazoe: the ippatsu and the red five, 2 chips.
    expect(settle(KAZOE)).toMatchObject({ han: 13, limit: 'yonbaiman', ...child(32_000, 2) });
    expect(settle(YAKUMAN)).toMatchObject({ han: 0, limit: 'yakuman', ...child(32_000, 10) });
    expect(settle(ONE_LESS)).toMatchObject({ han: 12, limit: 'sanbaiman', ...child(24_000, 1) });
  });

  test('the same for the dealer', () => {
    expect(balances({ ...KAZOE, seat: 0, from: 2 })).toEqual({ points: [48_000, 0, -48_000, 0], chips: [2, 0, -2, 0] });
    expect(balances({ ...YAKUMAN, seat: 0, from: 2 })).toEqual({ points: [48_000, 0, -48_000, 0], chips: [10, 0, -10, 0] });
  });

  test('the same by Tsumo', () => {
    // One han more for Tsumo. 2 chips from each, against 5 for a yakuman.
    const { from: _, ...kazoe } = KAZOE;
    expect(settle(kazoe)).toMatchObject({ han: 14, limit: 'yonbaiman', points: [-16_000, 32_000, -8_000, -8_000], chips: [-2, 6, -2, -2] });
    const { from: __, ...yakuman } = YAKUMAN;
    expect(balances(yakuman)).toEqual({ points: [-16_000, 32_000, -8_000, -8_000], chips: [-5, 15, -5, -5] });
  });

  test('a yakuman keeps the other chips of the hand', () => {
    // Riichi with ippatsu, a red three, and one ura (indicator 3z, the winning pair of 4z are two): 10 + 1 + 1 + 2.
    const win: Win = { ...RON, hand: '222m3p3p3pr666s999s4z', tile: '4z', riichi: 'riichi', ippatsu: true, ura: '3z' };
    expect(settle(win)).toMatchObject({ yaku: ['four-concealed-triplets yakuman'], dora: [], ...child(32_000, 14) });
  });
});

describe('chips', () => {
  test('one for each ura dora and one for ippatsu, but none for ordinary dora', () => {
    // Riichi 1, Ippatsu 1, two dora (4z), two ura (4z) = 6 han, a haneman. 3 chips.
    const win: Win = { ...RON, hand: '123m789p456s44z35m', tile: '4m', riichi: 'riichi', ippatsu: true, dora: '3z', ura: '3z' };
    expect(settle(win)).toMatchObject({ han: 6, dora: ['dora 2', 'ura-dora 2'], ...child(12_000, 3) });
  });
  test('each gold tile in an open hand, the Golden Pei and the Golden Hatsu included', () => {
    // Hatsu 1 and four gold = 5 han, a mangan. 4 chips.
    const win: Win = { ...RON, melds: ['pon 6zg6z6z'], hand: '5mg67m7pg89p24s4zg4z', tile: '3s' };
    expect(settle(win)).toMatchObject({ yaku: ['green-dragon 1'], dora: ['gold 4'], ...child(8_000, 4) });
    // The same tiles in a closed hand: Riichi 1 and Hatsu 1. 30 + 8 + 2 = 40 fu. 2 han = 2,600, no chips.
    const closed: Win = { ...RON, hand: '6zg6z6z5mg67m7pg89p24s4zg4z', tile: '3s', riichi: 'riichi' };
    expect(settle(closed)).toMatchObject({ yaku: ['green-dragon 1', 'riichi 1'], dora: [], fu: 40, ...child(2_600, 0) });
  });
});
