/** Who pays whom after a hand. The engine gives the changes of each player, and this finds the payments behind them. */
import type { HandResult } from '../../engine/types';
import { SEATS, type Seat } from '../../shared/seats';

/**
 * Nearly always one player pays another. Two players without tenpai pay two with it: then nobody pays anybody in particular, and all four
 * share one entry. Each payer pays an equal part of the amounts, and each receiver gets one.
 */
export interface Payment {
  from: Seat[];
  to: Seat[];
  points: number;
  chips: number;
}

export interface Settlement {
  payments: Payment[];
  /** Chips for the Golden Pei. They changed hands during the hand, and need not go to a winner. */
  earlier: Payment[];
  /** Riichi sticks come from the table, not from a player. */
  sticks: { to: Seat; points: number }[];
}

type Line = readonly number[];

/** Adds what each player pays each other one. Several winners share what a player pays in the proportion of what they get. */
function split(payments: Payment[], deltas: Line, what: 'points' | 'chips'): void {
  const total = deltas.reduce((sum, delta) => sum + Math.max(0, delta), 0);
  for (const to of SEATS.filter((seat) => deltas[seat]! > 0)) {
    for (const from of SEATS.filter((seat) => deltas[seat]! < 0)) {
      let payment = payments.find((one) => one.from[0] === from && one.to[0] === to);
      if (!payment) payments.push((payment = { from: [from], to: [to], points: 0, chips: 0 }));
      payment[what] += (-deltas[from]! * deltas[to]!) / total;
    }
  }
}

const isEarly = (id: string) => id.startsWith('golden-pei');

export function paymentsOf({ wins, pointLines, chips }: Pick<HandResult, 'wins' | 'pointLines' | 'chips'>): Settlement {
  const payments: Payment[] = [];
  const earlier: Payment[] = [];
  const sticks: Settlement['sticks'] = [];
  // Hand by hand, because one player can win and be liable for the yakuman of another.
  for (const { result } of wins) split(payments, result.pointDeltas, 'points');
  for (const { id, deltas } of pointLines) {
    const receivers = SEATS.filter((seat) => deltas[seat]! > 0);
    if (id === 'riichi') sticks.push(...receivers.map((to) => ({ to, points: deltas[to]! })));
    else if (id === 'noten' && receivers.length === 2) {
      const points = deltas[receivers[0]!]! + deltas[receivers[1]!]!;
      payments.push({ from: SEATS.filter((seat) => deltas[seat]! < 0), to: receivers, points, chips: 0 });
    } else if (id !== 'hand' || wins.length === 0) {
      // Several players with a Nagashi Mangan would pay each other the same, so only the others pay. The dealer pays, or gets, twice as much.
      split(payments, deltas, 'points');
    }
  }
  for (const { id, deltas } of chips) split(isEarly(id) ? earlier : payments, deltas, 'chips');
  // Whoever gets something from several players stands in one place.
  const receivers = [...new Set(payments.map(({ to }) => to[0]!))];
  return { payments: receivers.flatMap((seat) => payments.filter(({ to }) => to[0] === seat)), earlier, sticks };
}
