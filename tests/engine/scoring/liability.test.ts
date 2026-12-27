/** Liability (EMA 3.3.7): who feeds the last set of Big Three Dragons or Big Four Winds. South wins. */
import { describe, expect, test } from 'vitest';
import { honbaPayment } from '../../../src/engine/scoring/payments';
import { balances, type Win } from '../../support/fixture';

/** West fed the Haku, North the Hatsu, and East the Chun last. */
const DRAGONS = ['pon 5z5z5z@2', 'pon 6z6z6z@3', 'pon 7z7z7z@0'];
const HAND = { hand: '23m99p', tile: '4m' };

describe('Big Three Dragons', () => {
  test('by Tsumo, the liable player alone pays all of it, with the chips of all three', () => {
    expect(balances({ ...HAND, melds: DRAGONS })).toEqual({ points: [-32_000, 32_000, 0, 0], chips: [-15, 15, 0, 0] });
  });
  test('by Ron from somebody else, both pay half', () => {
    expect(balances({ ...HAND, melds: DRAGONS, from: 2 })).toEqual({ points: [-16_000, 32_000, -16_000, 0], chips: [-5, 10, -5, 0] });
  });
  test('by Ron from the liable player, that player pays everything', () => {
    expect(balances({ ...HAND, melds: DRAGONS, from: 0 })).toEqual({ points: [-32_000, 32_000, 0, 0], chips: [-10, 10, 0, 0] });
  });
  test('the dealer gets 48,000 in the same way', () => {
    const win: Win = { ...HAND, melds: ['pon 5z5z5z@2', 'pon 6z6z6z@3', 'daiminkan 7z7z7z7zr@1'], seat: 0, from: 3 };
    expect(balances(win)).toEqual({ points: [48_000, -24_000, 0, -24_000], chips: [10, -5, 0, -5] });
  });
  test('nobody is liable if the last set was not fed, or if one set is still concealed', () => {
    const drawn: Win = { ...HAND, melds: ['pon 5z5z5z@2', 'pon 6z6z6z@3', 'ankan 7z7z7z7zr'] };
    const usual = { points: [-16_000, 32_000, -8_000, -8_000], chips: [-5, 15, -5, -5] };
    expect(balances(drawn)).toEqual(usual);
    expect(balances({ melds: ['pon 5z5z5z@2', 'pon 6z6z6z@0'], hand: '777z23m99p', tile: '4m' })).toEqual(usual);
  });
  test('a closed kan on the table is one of the sets', () => {
    const win: Win = { ...HAND, melds: ['ankan 5z5z5z5zr', 'pon 6z6z6z@3', 'pon 7z7z7z@0'] };
    expect(balances(win)).toEqual({ points: [-32_000, 32_000, 0, 0], chips: [-15, 15, 0, 0] });
  });
  test('it covers this yakuman only', () => {
    // All Honors as well. West deals in: 32,000 for it, and half of the dragons. 10 + 5 chips.
    const win: Win = { melds: [...DRAGONS, 'pon 111z@3'], hand: '3z', tile: '3z', from: 2 };
    expect(balances(win)).toEqual({ points: [-16_000, 64_000, -48_000, 0], chips: [-5, 20, -15, 0] });
  });
  test('the other chips of the hand are paid as usual', () => {
    // A Golden Pei pair: one chip from each player on a Tsumo, and 15 more from East.
    const win: Win = { melds: DRAGONS, hand: '23m4zg4z', tile: '4m' };
    expect(balances(win)).toEqual({ points: [-32_000, 32_000, 0, 0], chips: [-16, 18, -1, -1] });
  });
});

test('Big Four Winds: whoever fed the fourth wind', () => {
  const melds = ['pon 111z@0', 'pon 222z@2', 'pon 333z@0', 'pon 444z@3'];
  expect(balances({ melds, hand: '9p', tile: '9p' })).toEqual({ points: [0, 32_000, 0, -32_000], chips: [0, 15, 0, -15] });
  expect(balances({ melds, hand: '9p', tile: '9p', from: 0 })).toEqual({ points: [-16_000, 32_000, 0, -16_000], chips: [-5, 10, 0, -5] });
});

test('honba: from the discarder alone on a Ron, and from the liable player alone on a Tsumo', () => {
  expect(honbaPayment({ seat: 1, from: 2, liable: 0 }, 3_000)).toEqual([0, 3_000, -3_000, 0]);
  expect(honbaPayment({ seat: 1, from: null, liable: 0 }, 3_000)).toEqual([-3_000, 3_000, 0, 0]);
  expect(honbaPayment({ seat: 1, from: null, liable: null }, 3_000)).toEqual([-1_000, 3_000, -1_000, -1_000]);
});
