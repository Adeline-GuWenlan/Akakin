import { expect } from 'vitest';
import { scoreWin } from '../../../src/engine/scoring/score';
import type { WinContext } from '../../../src/engine/scoring/types';
import { chipTotals } from '../../support/fixture';
import { seededRandom } from '../../support/players';
import { randomWin, type Options } from '../../support/random-hands';
import { reference } from '../../support/reference';

/** Compare the engine with the reference on random hands. Returns how often each yaku was part of a result. */
export function crossCheck(seed: number, hands: number, options: Options): Map<string, number> {
  const random = seededRandom(seed);
  const seen = new Map<string, number>();
  const note = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
  for (let i = 0; i < hands; i++) {
    const win = randomWin(random, options);
    const result = scoreWin(win);
    const expected = reference(win);
    const actual = result && { points: result.pointDeltas, chips: chipTotals(result), han: result.han, fu: result.fu };
    const wanted = expected && { points: expected.points, chips: expected.chips, han: expected.han, fu: expected.fu };
    if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
      throw new Error(`Hand ${i}: ${describeWin(win)}\nengine ${JSON.stringify(result, null, 1)}\nreference ${JSON.stringify(expected)}`);
    }
    if (!result) note('no yaku');
    for (const line of result?.yaku ?? []) note(line.id);
    if (result?.limit) note(result.limit);
    if (result && result.yakuman > 1) note('several yakuman');
    if (result?.liable != null) note('liable');
    if (result?.wilds.some(({ tile, as }) => tile !== '7zr' || as !== 33)) note('wild');
  }
  return seen;
}

export function expectSeen(seen: Map<string, number>, ids: readonly string[], least: number): void {
  expect(ids.filter((id) => (seen.get(id) ?? 0) < least).map((id) => `${id}: ${seen.get(id) ?? 0}`)).toEqual([]);
}

function describeWin({ concealed, melds, winningTile, ...rest }: WinContext): string {
  const melded = melds.map((meld) => `${meld.type}(${meld.tiles.join(' ')} from ${meld.from})`);
  return `${[...concealed].sort().join(' ')} + ${winningTile} ${melded.join(' ')}\n${JSON.stringify(rest)}`;
}
