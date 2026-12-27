/** Who pays what. Payments round up to 100 points for each payer. */
import { SEATS, type Seat } from '../../shared/seats';

interface Winner {
  seat: Seat;
  /** The single payer of a Ron, or null for a Tsumo. */
  from: Seat | null;
  /** Who is liable for a yakuman of this winner. */
  liable?: Seat | null;
}

const roundUp = (points: number) => Math.ceil(points / 100) * 100;

export const noDeltas = (): number[] => [0, 0, 0, 0];

export function addDeltas(target: number[], deltas: readonly number[]): void {
  for (const seat of SEATS) target[seat]! += deltas[seat]!;
}

/** The change per seat when each payer pays `amount(payer)`. */
function pay({ seat, from }: Winner, amount: (payer: Seat) => number): number[] {
  const deltas = noDeltas();
  for (const payer of SEATS) {
    if (payer === seat || (from !== null && payer !== from)) continue;
    const paid = amount(payer);
    deltas[payer]! -= paid;
    deltas[seat]! += paid;
  }
  return deltas;
}

export function pointPayment(winner: Winner, dealer: Seat, basePoints: number): number[] {
  if (winner.from !== null) return pay(winner, () => roundUp(basePoints * (winner.seat === dealer ? 6 : 4)));
  return pay(winner, (payer) => roundUp(basePoints * (winner.seat === dealer || payer === dealer ? 2 : 1)));
}

/**
 * `total` from the single payer of a Ron, or a third of it from each payer of a Tsumo. A liable player pays all of it on
 * a Tsumo, as if they had dealt in.
 */
export function honbaPayment(winner: Winner, total: number): number[] {
  if (winner.from !== null) return pay(winner, () => total);
  return winner.liable == null ? pay(winner, () => total / 3) : payAlone(winner.seat, winner.liable, total);
}

const payAlone = (seat: Seat, from: Seat, total: number) => pay({ seat, from }, () => total);

/** The liable player pays everything on a Tsumo, and shares it equally with the discarder on a Ron. */
export function liablePayment({ seat, from }: Winner, liable: Seat, total: number): number[] {
  if (from === null || from === liable) return payAlone(seat, liable, total);
  const deltas = payAlone(seat, liable, total / 2);
  addDeltas(deltas, payAlone(seat, from, total / 2));
  return deltas;
}

export const chipPayment = (winner: Winner, each: number): number[] => pay(winner, () => each);
