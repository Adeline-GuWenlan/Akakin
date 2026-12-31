/** What must hold in every state of every match. Throws with a description of what is broken. */
import { expect } from 'vitest';
import { heldTiles, pendingSeats, remaining, timeoutAction } from '../../src/engine/legal';
import { TILES, type TileId } from '../../src/engine/tiles';
import { paymentsOf } from '../../src/client/table/settlement';
import type { HandResult, MatchState } from '../../src/engine/types';
import { DEAD_WALL } from '../../src/engine/wall';
import { SEATS } from '../../src/shared/seats';

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);
const ALL = [...TILES].sort().join();

/** Every tile in the place where it physically is. A called tile is in the meld, not in the river. */
export function tilesInPlay(state: MatchState): TileId[] {
  return [
    ...state.wall.slice(state.drawIndex, DEAD_WALL),
    ...state.wall.slice(DEAD_WALL + state.kans),
    ...state.seats.flatMap((hand) => [
      ...heldTiles(hand),
      ...hand.melds.flatMap((meld) => meld.tiles),
      ...hand.discards.filter((d) => d.calledBy === null).map((d) => d.tile),
    ]),
  ];
}

/** Who pays whom, as the result shows it, and the sticks add up to what the hand has changed. */
export function checkPayments(result: HandResult): void {
  const { payments, earlier, sticks } = paymentsOf(result);
  const points = SEATS.map(() => 0);
  const chips = SEATS.map(() => 0);
  for (const { from, to, points: paid, chips: given } of [...payments, ...earlier]) {
    if (paid < 0 || given < 0 || paid + given === 0) throw new Error('A payment of nothing.');
    for (const seat of from) (points[seat]! -= paid / from.length, chips[seat]! -= given / from.length);
    for (const seat of to) (points[seat]! += paid / to.length, chips[seat]! += given / to.length);
  }
  for (const stick of sticks) points[stick.to]! += stick.points;
  if (points.join() !== result.pointDeltas.join()) throw new Error(`The payments make ${points}, not ${result.pointDeltas}.`);
  if (chips.join() !== result.chipDeltas.join()) throw new Error(`The payments make ${chips} chips, not ${result.chipDeltas}.`);
}

export function checkState(state: MatchState): void {
  if (state.result) checkPayments(state.result);
  if (tilesInPlay(state).sort().join() !== ALL) throw new Error('The 136 tiles are not conserved.');
  if (sum(state.points) + 1000 * state.bets !== 100_000) throw new Error('Points and riichi bets are not conserved.');
  if (sum(state.chips) !== 4 * 20) throw new Error('Chips are not conserved.');
  if (remaining(state) < 0 || state.kans > 4) throw new Error('The wall is overdrawn.');

  const { step } = state;
  for (const seat of SEATS) {
    const { concealed, drawn, melds, riichi, discards } = state.seats[seat]!;
    const discarding = step.type === 'turn' && step.seat === seat;
    // A kan that may still be robbed has been laid down, and its replacement tile is not drawn yet.
    const size = concealed.length + (drawn ? 1 : 0) + 3 * melds.length;
    const expected = discarding ? 14 : 13;
    if (step.type !== 'result' && step.type !== 'over' && size !== expected) {
      throw new Error(`Seat ${seat} holds ${size} tiles.`);
    }
    if (riichi && !melds.every((meld) => meld.type === 'ankan')) throw new Error('An open hand is in riichi.');
    if (riichi && riichi.waits.length === 0) throw new Error('A riichi hand waits for nothing.');
    if ((riichi?.open ?? false) !== Array.isArray(riichi?.shown)) throw new Error('Only an Open Riichi shows tiles.');
    if (riichi?.shown?.some((tile) => !concealed.includes(tile))) throw new Error('A shown tile has left the hand.');
    if (discards.filter((d) => d.riichi).length !== (riichi ? 1 : 0)) throw new Error('Riichi without its discard.');
  }

  const pending = pendingSeats(state);
  if (step.type !== 'over' && pending.length === 0) throw new Error('The match is stuck.');
  for (const seat of pending) if (!timeoutAction(state, seat)) throw new Error('A seat cannot time out.');
  if (step.type === 'turn') {
    const hand = heldTiles(state.seats[step.seat]!);
    for (const action of step.options[step.seat]!) {
      if (action.type === 'discard' || action.type === 'riichi') expect(hand).toContain(action.tile);
      if (action.type === 'ankan') expect(hand).toEqual(expect.arrayContaining(action.tiles));
    }
  }
  if (step.type === 'claim') {
    for (const seat of SEATS) {
      for (const action of step.options[seat]!) {
        if ('tiles' in action) expect(state.seats[seat]!.concealed).toEqual(expect.arrayContaining(action.tiles));
      }
    }
  }
}
