/** A match in play: the engine's state together with its clock. The only place where time turns into an action. */
import { isPending, timeoutAction } from '../engine/legal';
import { IllegalAction, applyAction, createMatch, type MatchOptions } from '../engine/match';
import type { Action, MatchState } from '../engine/types';
import { viewFor } from '../engine/view';
import type { TableView } from '../shared/protocol';
import { SEATS, type Seat } from '../shared/seats';
import { DecisionClock } from './clock';

export type PlayOutcome = 'applied' | 'stale' | 'illegal';

export class Table {
  private state: MatchState;
  private readonly clock = new DecisionClock();

  constructor(options: MatchOptions, now: number) {
    this.state = createMatch(options);
    this.clock.update(this.asked(), now);
  }

  /**
   * Apply a player's answer. `decision` must be the seat's open decision, so an answer to an earlier one, a repeat, or a
   * click that comes after the timeout changes nothing.
   */
  play(seat: Seat, decision: number, action: Action, now: number): PlayOutcome {
    this.expire(now);
    if (!isPending(this.state.step, seat) || this.state.decisions[seat] !== decision) return 'stale';
    try {
      this.advance(seat, action, now);
      return 'applied';
    } catch (error) {
      if (error instanceof IllegalAction) return 'illegal';
      throw error;
    }
  }

  /** Act for every seat whose time is up. Returns whether anything changed. */
  expire(now: number): boolean {
    let changed = false;
    for (let first = this.clock.first(); first && first.deadline <= now; first = this.clock.first()) {
      this.advance(first.seat, timeoutAction(this.state, first.seat)!, now);
      changed = true;
    }
    return changed;
  }

  /** The match is finished and everybody has left its last result. */
  get over(): boolean {
    return this.state.step.type === 'over';
  }

  nextDeadline(): number | null {
    return this.clock.first()?.deadline ?? null;
  }

  view(seat: Seat): TableView {
    return { ...viewFor(this.state, seat), clock: this.clock.view(seat) };
  }

  private advance(seat: Seat, action: Action, now: number): void {
    const { deal } = this.state;
    this.state = applyAction(this.state, seat, action);
    if (this.state.deal !== deal) this.clock.newHand();
    this.clock.update(this.asked(), now);
  }

  private asked() {
    const { step, decisions } = this.state;
    return SEATS.map((seat) =>
      isPending(step, seat) ? { id: decisions[seat]!, timed: step.type !== 'result' } : null,
    );
  }
}
