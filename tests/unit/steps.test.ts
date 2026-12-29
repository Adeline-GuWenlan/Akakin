import { describe, expect, test } from 'vitest';
import { stepTimes, stepsAt } from '../../src/client/table/steps';
import { RESULT_MS } from '../../src/shared/protocol';

const winners = (n: number) => stepTimes({ wins: Array(n).fill({}), special: [] } as never);
const last = (times: number[]) => times.at(-1)!;

describe('the steps of a result', () => {
  test('one winner: the hand, its value, then the changes', () => {
    expect(winners(1)).toEqual([0, 1_500, 3_500]);
  });
  test('the hands of several winners come one after another', () => {
    expect(winners(2)).toEqual([0, 1_500, 3_000, 4_500, 6_500]);
    expect(winners(3)).toEqual([0, 1_500, 3_000, 4_500, 6_000, 7_500, 9_500]);
  });
  test('nobody waits for long', () => {
    expect(last(winners(1))).toBeLessThanOrEqual(6_000);
    expect(last(winners(3))).toBeLessThanOrEqual(10_000);
    expect(last(winners(3))).toBeLessThan(RESULT_MS);
  });
  test('Maneman and Nagashi Mangan have the steps of one winner, and a draw has two', () => {
    expect(stepTimes({ wins: [], special: [{ seat: 1, from: null, limit: 'mangan' }] })).toEqual(winners(1));
    expect(stepTimes({ wins: [], special: [] })).toEqual([0, 2_500]);
  });
  test('the step depends only on the time that has passed', () => {
    expect([0, 1_499, 1_500, 3_499, 3_500, 30_000].map((elapsed) => stepsAt(winners(1), elapsed))).toEqual([1, 1, 2, 2, 3, 3]);
    // The clock of this computer can be a little behind.
    expect(stepsAt(winners(1), -200)).toBe(1);
  });
});
