import { describe, expect, test } from 'vitest';
import { paymentsOf, type Settlement } from '../../src/client/table/settlement';
import type { HandResult } from '../../src/engine/types';
import { RESULTS } from '../e2e/screens';
import { checkPayments } from '../support/invariants';

const settle = (result: HandResult) => (checkPayments(result), paymentsOf(result));
/** `0>1 8000 5`: seat 0 pays seat 1 8,000 points and 5 chips. */
const short = (list: Settlement['payments']) => list.map(({ from, to, points, chips }) => `${from.join('+')}>${to.join('+')} ${points} ${chips}`);
const of = (name: string) => {
  const { payments, earlier, sticks } = settle(RESULTS[name]!().result!);
  return { payments: short(payments), earlier: short(earlier), sticks: sticks.map(({ to, points }) => `${to} ${points}`) };
};

// All of these hands but the last ones have 3 honba and 2 riichi sticks from before.
describe('who pays whom', () => {
  test('a Tsumo of the dealer: all three pay the same', () => {
    expect(of('a win with everything')).toEqual({ payments: ['1>0 9500 5', '2>0 9500 5', '3>0 9500 5'], earlier: [], sticks: ['0 3000'] });
  });
  test('a Tsumo with unequal shares: the dealer pays twice as much, and the honba are equal', () => {
    // A yakuman: 16,000 from the dealer and 8,000 from the others, 1,500 for the honba, and 5 chips.
    expect(of('a win with four kans').payments).toEqual(['0>1 17500 5', '2>1 9500 5', '3>1 9500 5']);
  });
  test('two or three winners with one payer', () => {
    expect(of('two winners')).toEqual({ payments: ['0>1 6500 0', '0>2 6500 0'], earlier: [], sticks: ['1 2000'] });
    expect(of('three winners')).toEqual({ payments: ['0>1 36500 8', '0>2 16500 2', '0>3 12500 1'], earlier: [], sticks: ['1 4000', '2 1000', '3 1000'] });
  });
  test('a liable player pays a Tsumo alone, and shares a Ron, where the discarder pays the honba', () => {
    expect(of('a liable player pays a Tsumo alone').payments).toEqual(['2>1 36500 15']);
    expect(of('a liable player shares a Ron').payments).toEqual(['0>1 20500 5', '2>1 16000 5']);
  });
  test('a winner can be liable for another winner', () => {
    // East deals in to both. South gets 2,000 and is liable for half of the yakuman of West.
    const wins = [{ result: { pointDeltas: [-2_000, 2_000, 0, 0] } }, { result: { pointDeltas: [-16_000, -16_000, 32_000, 0] } }] as HandResult['wins'];
    const result = {
      wins,
      pointLines: [{ id: 'hand', deltas: [-18_000, -14_000, 32_000, 0] }, { id: 'honba', deltas: [-3_000, 1_500, 1_500, 0] }, { id: 'riichi', deltas: [0, 1_000, 0, 0] }],
      pointDeltas: [-21_000, -11_500, 33_500, 0],
      chips: [{ id: 'yakuman', deltas: [-5, -5, 10, 0] }],
      chipDeltas: [-5, -5, 10, 0],
    } as unknown as HandResult;
    expect(short(settle(result).payments)).toEqual(['0>1 3500 0', '0>2 17500 5', '1>2 16000 5']);
  });
  test('Maneman and Nagashi Mangan', () => {
    expect(of('Maneman')).toEqual({ payments: ['0>1 8000 0'], earlier: [], sticks: [] });
    expect(of('Nagashi Mangan').payments).toEqual(['0>1 4000 0', '2>1 2000 0', '3>1 2000 0']);
  });
  test('several Nagashi Mangan: those who have it pay each other nothing', () => {
    expect(of('two Nagashi Mangan')).toEqual({ payments: ['0>1 5500 0', '3>1 3500 0', '0>2 5500 0', '3>2 3500 0'], earlier: [], sticks: ['1 2000'] });
    // The dealer has one of them, and gets 4,000 from each.
    expect(of('two Nagashi Mangan, one of the dealer').payments).toEqual(['1>0 5500 0', '3>0 5500 0', '1>2 3500 0', '3>2 3500 0']);
  });
  test('tenpai: two and two share one entry, because nobody pays anybody in particular', () => {
    expect(of('one hand in tenpai').payments).toEqual(['0>1 1000 0', '2>1 1000 0', '3>1 1000 0']);
    expect(of('two hands in tenpai').payments).toEqual(['0+2>1+3 3000 0']);
    expect(of('three hands in tenpai').payments).toEqual(['1>0 1000 0', '1>2 1000 0', '1>3 1000 0']);
    // The sticks stay on the table.
    for (const name of ['four hands in tenpai', 'nobody is tenpai']) expect(of(name)).toEqual({ payments: [], earlier: [], sticks: [] });
  });
  test('chips for the Golden Pei stand apart, also if they went to somebody who did not win', () => {
    const { result } = RESULTS['a Ron without a riichi']!();
    result!.chips.unshift({ id: 'golden-pei', deltas: [0, -1, 1, 0] }, { id: 'golden-pei-kan', deltas: [-1, -1, 3, -1] });
    result!.chipDeltas = [-1, -2, 4, -1];
    const { payments, earlier } = settle(result!);
    expect(short(payments)).toEqual(['0>1 8400 0']);
    expect(short(earlier)).toEqual(['1>2 0 2', '0>2 0 1', '3>2 0 1']);
  });
});
