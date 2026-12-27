/**
 * Competing readings of a hand with wild tiles. Shiro Pocchi and the Golden Hatsu are drawn as the winning tile, the Aka
 * Chun can be held as well. All hands are South's.
 */
import { describe, expect, test } from 'vitest';
import { RULES } from '../../../src/engine/scoring/config';
import { scoreWin } from '../../../src/engine/scoring/score';
import { balances, contextOf, settle, wildsIn, yakuIn, type Win } from '../../support/fixture';

/**
 * Closed and in riichi, waiting for 9p or 4z. Both are a triplet, the other one is the pair.
 * Riichi 1, Tsumo 1 and the red Shiro Pocchi 1 are 3 han and 1 chip each way.
 */
const TWO_WAYS: Win = { hand: '234m567m345s99p44z', tile: '5zr', riichi: 'riichi' };

describe('Shiro Pocchi between two faces', () => {
  test('the higher payment wins, even with fewer chips', () => {
    // Two indicators for 9p. As 9p: six dora and two ura (the pair of 4z) = 11 han, a sanbaiman, 3 chips.
    // As 4z: four dora and three ura = 10 han, a baiman, 4 chips.
    const win: Win = { ...TWO_WAYS, dora: '88p', ura: '3z' };
    expect(wildsIn(win)).toEqual(['5zr=9p']);
    expect(settle(win)).toMatchObject({ han: 11, limit: 'sanbaiman' });
    expect(balances(win)).toEqual({ points: [-12_000, 24_000, -6_000, -6_000], chips: [-3, 9, -3, -3] });
  });

  test('more han with the same payment loses to more chips', () => {
    // The same with ippatsu, 1 han and 1 chip more: 12 han and 4 chips as 9p, 11 han and 5 chips as 4z.
    // Both are a sanbaiman.
    const win: Win = { ...TWO_WAYS, dora: '88p', ura: '3z', ippatsu: true };
    expect(wildsIn(win)).toEqual(['5zr=4z']);
    expect(settle(win)).toMatchObject({ han: 11, limit: 'sanbaiman' });
    expect(balances(win)).toEqual({ points: [-12_000, 24_000, -6_000, -6_000], chips: [-5, 15, -5, -5] });
  });

  test('a tie in points and han is decided by chips', () => {
    // One indicator each. As 9p: three dora and two ura. As 4z: two dora and three ura. 8 han each, a baiman.
    const win: Win = { ...TWO_WAYS, dora: '8p', ura: '3z' };
    expect(wildsIn(win)).toEqual(['5zr=4z']);
    expect(settle(win)).toMatchObject({ han: 8, points: [-8_000, 16_000, -4_000, -4_000], chips: [-4, 12, -4, -4] });
    // With the indicators the other way round, so is the choice.
    expect(wildsIn({ ...win, dora: '3z', ura: '8p' })).toEqual(['5zr=9p']);
  });

  test('a tie in everything goes to more fu, then to the lowest face, in whatever order the tiles are held', () => {
    // 3 han each. 9p and 4z both give a concealed triplet of 8 fu, so nothing differs: 9p comes first.
    expect(wildsIn(TWO_WAYS)).toEqual(['5zr=9p']);
    const context = contextOf(TWO_WAYS);
    for (let turn = 1; turn < context.concealed.length; turn++) {
      const concealed = [...context.concealed.slice(turn), ...context.concealed.slice(0, turn)];
      expect(scoreWin({ ...context, concealed })).toEqual(scoreWin(context));
      expect(scoreWin({ ...context, concealed: concealed.reverse() })).toEqual(scoreWin(context));
    }
    expect(RULES.preferredReading).toEqual(['points', 'chips', 'han', 'fu']);
  });

  test('a wild tile stays itself if nothing is gained', () => {
    // 55z and 99p: as Haku it is a dragon triplet, which is worth a han more than 999p.
    const win: Win = { hand: '234m567m345s99p5z5z', tile: '5zr', riichi: 'riichi' };
    expect(wildsIn(win)).toEqual(['5zr=5z']);
    expect(yakuIn(win)).toEqual(['riichi 1', 'tsumo 1', 'white-dragon 1']);
  });
});

test('a yakuman beats a Yonbaiman with the same payment, because it has more chips', () => {
  // 222333444m 6667m: as 7m the wild tile completes Four Concealed Triplets, as 5m a Full Flush.
  // 5m is dora and ura dora, so it would give 14 han: Riichi 1, Tsumo 1, Full Flush 6, All Simples 1, Three Concealed
  // Triplets 2, red 1, dora 1, ura 1. That is a Yonbaiman of 32,000 with 2 chips. The yakuman has 5 + 1 chips.
  const win: Win = { hand: '2223334446667m', tile: '5zr', riichi: 'riichi', dora: '4m', ura: '4m' };
  expect(wildsIn(win)).toEqual(['5zr=7m']);
  expect(settle(win)).toMatchObject({ yaku: ['four-concealed-triplets yakuman'], dora: [], han: 0 });
  expect(balances(win)).toEqual({ points: [-16_000, 32_000, -8_000, -8_000], chips: [-6, 18, -6, -6] });
  // A real 5m has no other face: 13 han without the red dora, and only the ura chip.
  const kazoe = settle({ ...win, tile: '5m' });
  expect(kazoe).toMatchObject({ han: 13, limit: 'yonbaiman', points: [-16_000, 32_000, -8_000, -8_000], chips: [-1, 3, -1, -1] });
});

test('among equal yakuman, the face with more ura chips is taken', () => {
  // 1112345678999s with any sou is Nine Gates. As 5s there are two ura: 2 + red 1 + yakuman 5 = 8 chips from each.
  const win: Win = { hand: '1112345678999s', tile: '5zr', riichi: 'riichi', ura: '4s' };
  expect(wildsIn(win)).toEqual(['5zr=5s']);
  expect(settle(win)).toMatchObject({ yaku: ['nine-gates yakuman'] });
  expect(balances(win)).toEqual({ points: [-16_000, 32_000, -8_000, -8_000], chips: [-8, 24, -8, -8] });
});

describe('the Aka Chun', () => {
  /** 123p 456m 789s and 77z 55p with the Aka Chun: either 777z and 55p, or 555p and 77z. */
  const HELD: Win = { from: 0, hand: '123p456m78s7z7z7zr5p5px', tile: '9s', riichi: 'riichi' };

  test('held, it can be a Chun or a five, whichever pays more', () => {
    // As Chun: Riichi 1, Chun 1, red 1, prismatic 1 and two dora = 6 han. As 5p: Riichi 1, red 1, prismatic 1 and three
    // dora = 6 han as well. Same haneman, same 2 chips. Fu decide: 30 + 777z 8 = 38 and 30 + 555p 4 + 77z 2 = 36, both 40.
    // So it stays a Chun.
    const even: Win = { ...HELD, dora: '4p' };
    expect(settle(even)).toMatchObject({ han: 6, fu: 40, points: [-12_000, 12_000, 0, 0], chips: [-2, 2, 0, 0] });
    expect(wildsIn(even)).toEqual(['7zr=7z']);
    // With 5p as ura dora too: 8 han and 4 chips as a Chun, 9 han and 5 chips as a 5p. Both are a baiman.
    const more: Win = { ...even, ura: '4p' };
    expect(settle(more)).toMatchObject({ han: 9, points: [-16_000, 16_000, 0, 0], chips: [-5, 5, 0, 0] });
    expect(wildsIn(more)).toEqual(['7zr=5p']);
  });

  test('it is one red dora and one chip as a Chun and as a five, but only in a closed hand', () => {
    // The pair of Chun: Riichi 1 and red 1. 30 + dragon pair 2 + closed wait 2 = 34 -> 40 fu. 2 han = 2,600.
    const chun: Win = { from: 0, hand: '234m678p7zr7z123s46s', tile: '5s', riichi: 'riichi' };
    expect(balances(chun)).toEqual({ points: [-2_600, 2_600, 0, 0], chips: [-1, 1, 0, 0] });
    // 5s 6s 7s, a two-sided wait: Riichi 1, Pinfu 1, red 1. 3 han 30 fu = 3,900.
    const five: Win = { from: 0, hand: '234m678p99s123s7zr6s', tile: '7s', riichi: 'riichi' };
    expect(balances(five)).toEqual({ points: [-3_900, 3_900, 0, 0], chips: [-1, 1, 0, 0] });
    // Open: still a five, but no dora and no chip. All Simples 1: 20 + 2 -> 30 fu.
    const open: Win = { from: 0, melds: ['pon 222m'], hand: '234m678p88s7zr6s', tile: '7s' };
    expect(wildsIn(open)).toEqual(['7zr=5s']);
    expect(settle(open)).toMatchObject({ yaku: ['all-simples 1'], dora: [], points: [-1_000, 1_000, 0, 0] });
    expect(balances(open)!.chips).toEqual([0, 0, 0, 0]);
  });

  test('in a called set it is a Chun', () => {
    // Chun 1: 20 + 4 + 2 = 26 -> 30 fu. No red dora in an open hand.
    const win: Win = { from: 0, melds: ['pon 7zr7z7z'], hand: '234m678p99s46s', tile: '5s' };
    expect(settle(win)).toMatchObject({ yaku: ['red-dragon 1'], dora: [], points: [-1_000, 1_000, 0, 0], chips: [0, 0, 0, 0] });
    expect(wildsIn(win)).toEqual([]);
  });

  test('drawn as the winning tile it can be any five, but a Ron on it is a Chun', () => {
    // Riichi 1, Tsumo 1, red 1. 20 + 2 + 2 = 24 -> 30 fu. 3 han 30 fu = 1,000 / 2,000. 1 chip each.
    const drawn: Win = { hand: '234m678p99s123s46p', tile: '7zr', riichi: 'riichi' };
    expect(wildsIn(drawn)).toEqual(['7zr=5p']);
    expect(balances(drawn)).toEqual({ points: [-2_000, 4_000, -1_000, -1_000], chips: [-1, 3, -1, -1] });
    expect(settle({ ...drawn, from: 0 })).toBeNull();
  });
});

describe('Shiro Pocchi and Golden Hatsu', () => {
  test('Shiro Pocchi is one red dora and one chip as a Haku and as a wild tile, in a closed hand only', () => {
    // Haku pair held: Riichi 1 and red 1. 30 + dragon pair 2 + closed wait 2 = 34 -> 40 fu. 2 han = 2,600.
    const haku: Win = { from: 0, hand: '234m678p5zr5z123s46s', tile: '5s', riichi: 'riichi' };
    expect(balances(haku)).toEqual({ points: [-2_600, 2_600, 0, 0], chips: [-1, 1, 0, 0] });
    // Wild 5s by Tsumo: Riichi 1, Tsumo 1, red 1. 20 + 2 + 2 -> 30 fu. 1,000 / 2,000.
    const wild: Win = { hand: '234m678p99s123s46s', tile: '5zr', riichi: 'riichi' };
    expect(balances(wild)).toEqual({ points: [-2_000, 4_000, -1_000, -1_000], chips: [-1, 3, -1, -1] });
    // Open it is not wild and counts for nothing: Haku 1 as a triplet. 20 + 4 + 2 = 26 -> 30 fu.
    const open: Win = { from: 0, melds: ['pon 5zr5z5z'], hand: '234m678p99s46s', tile: '5s' };
    expect(settle(open)).toMatchObject({ yaku: ['white-dragon 1'], dora: [] });
    expect(balances(open)).toEqual({ points: [-1_000, 1_000, 0, 0], chips: [0, 0, 0, 0] });
    expect(settle({ melds: ['pon 666z'], hand: '234m678p99s46s', tile: '5zr' })).toBeNull();
  });

  test('the Golden Hatsu is wild only in an open hand, and always a gold dora there', () => {
    // All Simples 1 and gold 1. 20 + pon 2 + closed wait 2 + Tsumo 2 = 26 -> 30 fu. 2 han = 500 / 1,000. 1 chip each.
    const open: Win = { melds: ['pon 222m'], hand: '234m678p88s46s', tile: '6zg' };
    expect(wildsIn(open)).toEqual(['6zg=5s']);
    expect(settle(open)).toMatchObject({ yaku: ['all-simples 1'], dora: ['gold 1'] });
    expect(balances(open)).toEqual({ points: [-1_000, 2_000, -500, -500], chips: [-1, 3, -1, -1] });
    expect(settle({ hand: '234m678p88s222m46s', tile: '6zg' })).toBeNull();
    // In a closed hand it is a plain Hatsu: Riichi 1, Hatsu 1. 30 + 666z by Ron 4 = 34 -> 40 fu. 2 han = 2,600.
    const closed: Win = { from: 0, hand: '234m678p123s99s6z6z', tile: '6zg', riichi: 'riichi' };
    expect(settle(closed)).toMatchObject({ yaku: ['green-dragon 1', 'riichi 1'], dora: [] });
    expect(balances(closed)).toEqual({ points: [-2_600, 2_600, 0, 0], chips: [0, 0, 0, 0] });
  });
});
