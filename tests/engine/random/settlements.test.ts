/**
 * Every hand of seeded matches is settled a second time, from the public course of the match and by the separate
 * calculator in `tests/support/reference.ts`. This checks what the engine passes to the scoring (winds, ippatsu, last
 * tile, robbed kans, riichi of the discarder) and what it adds: honba, riichi bets and the next dealer.
 */
import { expect, test } from 'vitest';
import type { WinContext } from '../../../src/engine/scoring/types';
import type { MatchState } from '../../../src/engine/types';
import { SEATS, type Seat } from '../../../src/shared/seats';
import { caller, sensible, type Style } from '../../support/players';
import { reference } from '../../support/reference';
import { playMatch } from '../../support/survey';

const add = (to: number[], ...more: number[][]) => to.map((n, i) => more.reduce((sum, list) => sum + list[i]!, n));

/** What the test notes about each riichi while it watches the match. */
interface Declared {
  open: boolean;
  first: boolean;
  /** Turns of this player since the declaration, and whether anybody called since. */
  draws: number;
  disturbed: boolean;
}

class Witness {
  settled = 0;
  private declared: (Declared | null)[] = [null, null, null, null];
  private anyCall = false;
  private discards = [0, 0, 0, 0];
  private chips = [0, 0, 0, 0];
  private before: MatchState | null = null;
  private event = -1;

  see = (state: MatchState): void => {
    const { before } = this;
    this.before = state;
    if (state.events.no === this.event) return;
    this.event = state.events.no;
    for (const event of state.events.list) {
      if (event.type === 'deal') {
        this.declared = [null, null, null, null];
        this.anyCall = false;
        this.discards = [0, 0, 0, 0];
        this.chips = [...state.chips];
      } else if (event.type === 'draw') {
        const own = this.declared[event.seat];
        if (own) own.draws += 1;
      } else if (event.type === 'riichi') {
        this.declared[event.seat] = {
          open: event.open,
          first: !this.anyCall && this.discards[event.seat] === 0,
          draws: 0,
          disturbed: false,
        };
      } else if (event.type === 'discard') {
        this.discards[event.seat]! += 1;
      } else if (['chi', 'pon', 'daiminkan'].includes(event.type)) this.disturb();
      else if (event.type === 'dora') this.disturb(); // A closed or added kan that was not robbed.
      else if (event.type === 'end' && event.reason === 'win') this.settle(before!, state);
    }
  };

  private disturb() {
    this.anyCall = true;
    for (const own of this.declared) if (own) own.disturbed = true;
  }

  private settle(before: MatchState, { result, points, chips, wall, next }: MatchState): void {
    const { step, dealer, round, honba, bets, kans } = before;
    const { wins } = result!;
    const winds = [27, 28, 29, 30];
    const left = 122 - kans - before.drawIndex;
    const indicators = (offset: number) => Array.from({ length: kans + 1 }, (_, i) => wall[126 + offset + 2 * i]!);
    let [hand, honbaLine, riichi] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    let expectedChips = [0, 0, 0, 0];
    let pot = bets;
    wins.forEach(({ seat, from, winningTile }) => {
      const held = before.seats[seat]!;
      const own = this.declared[seat]!;
      const tsumo = from === null;
      const other = tsumo ? null : this.declared[from];
      // The riichi of a discarder who is just declaring it is not established yet.
      const declaring = !tsumo && before.seats[from]!.discards.at(-1)?.riichi === true && step.type === 'claim' && step.source === 'discard';
      // Ippatsu lasts until the player's own next discard, so a Ron after that draw is too late.
      const ippatsu = own !== null && !own.disturbed && own.draws <= (tsumo ? 1 : 0);
      const context: WinContext = {
        seat,
        dealer,
        seatWind: winds[(seat - dealer + 4) % 4]!,
        roundWinds: round === 0 ? [27, 29] : [28, 30],
        concealed: held.concealed,
        melds: held.melds,
        winningTile,
        method: tsumo ? 'tsumo' : 'ron',
        from,
        riichi: own ? { open: own.open, double: own.first, ippatsu } : null,
        discarderInRiichi: !!other && !declaring,
        rinshan: step.type === 'turn' && step.draw === 'rinshan',
        chankan: step.type === 'claim' && step.source !== 'discard',
        lastTile: left === 0 && !(step.type === 'turn' && step.draw === 'rinshan') && !(step.type === 'claim' && step.source !== 'discard'),
        firstTurn: tsumo && !this.anyCall && this.discards[seat] === 0,
        doraIndicators: indicators(0),
        uraIndicators: own ? indicators(1) : [],
      };
      const value = reference(context)!;
      const perPayer = tsumo ? 500 * honba : 1_500 * honba;
      const honbaPaid = SEATS.map((s) => (s === seat ? 1_500 * honba : tsumo || s === from ? -perPayer : 0));
      const paid = own !== null && !own.open;
      if (paid) pot -= 1;
      hand = add(hand, value.points);
      honbaLine = add(honbaLine, honbaPaid);
      riichi = add(riichi, SEATS.map((s) => (s === seat && paid ? 1_000 : 0)));
      expectedChips = add(expectedChips, value.chips);
      this.settled += 1;
    });
    // The other bets go to the winner who sits first after the discarder.
    const first = wins.length === 1 ? wins[0]!.seat : ([1, 2, 3].map((n) => (wins[0]!.from! + n) % 4) as Seat[]).find((s) => wins.some((w) => w.seat === s))!;
    riichi[first]! += pot * 1_000;
    const expected = add(hand, honbaLine, riichi);
    expect(result!.pointLines.map((line) => line.deltas)).toEqual([hand, honbaLine, riichi]);
    // Chips paid for the Golden Pei during the hand are part of the result, too.
    const earlier = add(before.chips, this.chips.map((n) => -n));
    expect({ deltas: result!.pointDeltas, chips: result!.chipDeltas, points, totals: chips }).toEqual({
      deltas: expected,
      chips: add(expectedChips, earlier),
      points: add(before.points, expected),
      totals: add(before.chips, expectedChips),
    });
    if (next) {
      const stays = wins.some((w) => w.seat === dealer);
      expect(next).toMatchObject({ dealer: stays ? dealer : (dealer + 1) % 4, honba: stays ? honba + 1 : 0 });
    }
  }
}

test.each<[string, Style]>([
  ['sensible', sensible],
  ['caller', caller],
])('%s players: each win is worth what the second calculator says', { timeout: 60_000 }, (_, style) => {
  const witness = new Witness();
  let wins = 0;
  for (let seed = 5_000; seed < 5_100; seed++) {
    let deal = -1;
    playMatch(seed, style, (state) => {
      witness.see(state);
      if (state.result && state.deal !== deal) {
        deal = state.deal;
        wins += state.result.wins.length;
      }
    });
  }
  expect(witness.settled).toBe(wins);
  expect(wins).toBeGreaterThan(200);
});
