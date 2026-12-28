/** Plays complete seeded matches and checks the state after every single action. */
import { expect } from 'vitest';
import { forcedDiscard, pendingSeats } from '../../src/engine/legal';
import { applyAction, createMatch } from '../../src/engine/match';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { SEATS } from '../../src/shared/seats';
import { checkState } from './invariants';
import { checkView } from './leaks';
import { seededRandom, type Style } from './players';

/** Far above any real match. Reaching it means that the match does not end. */
const LIMIT = 20_000;

export function playMatch(seed: number, choose: Style, visit: (state: MatchState) => void): MatchState {
  const random = seededRandom(seed);
  let state = createMatch({ seed: `random-${seed}` });
  visit(state);
  for (let actions = 0; state.step.type !== 'over'; actions++) {
    if (actions === LIMIT) throw new Error('The match does not end.');
    const seats = pendingSeats(state);
    // The order of answers is random, too.
    const seat = seats[Math.floor(random() * seats.length)]!;
    // After a riichi the server discards for the player.
    state = applyAction(state, seat, forcedDiscard(state, seat) ?? choose(viewFor(state, seat), random));
    visit(state);
  }
  return state;
}

/** `reached` lists common events. Matches that never get to them would prove little. Rare events have their own tests. */
export function survey(choose: Style, seeds: { from: number; matches: number }, reached: string[]): void {
  const seen = new Set<string>();
  for (let seed = seeds.from; seed < seeds.from + seeds.matches; seed++) {
    let visits = 0;
    let deal = 0;
    try {
      const final = playMatch(seed, choose, (state) => {
        deal = state.deal;
        checkState(state);
        // Views take longer to check, so all four are checked in every eighth state and at each result.
        if (visits++ % 8 === 0 || state.step.type === 'result') for (const seat of SEATS) checkView(state, seat);
        for (const event of state.events.list) seen.add(event.type === 'end' ? event.reason : event.type);
      });
      expect(final.final!.standings.reduce((sum, s) => sum + s.total, 0)).toBe(0);
      expect(final.result!.last).toBe(true);
    } catch (error) {
      throw new Error(`Match ${seed}, deal ${deal}: ${(error as Error).message}`, { cause: error });
    }
  }
  expect([...seen].sort()).toEqual(expect.arrayContaining(reached));
}
