/** A match in play: the engine's state together with its clock. The only place where time turns into an action. */
import { forcedDiscard, isPending, timeoutAction } from '../engine/legal';
import { IllegalAction, applyAction, claimManeman, createMatch, type MatchOptions } from '../engine/match';
import type { TileId } from '../engine/tiles';
import type { Action, MatchState } from '../engine/types';
import { viewFor } from '../engine/view';
import type { TableView, TimeLimit } from '../shared/protocol';
import { SEATS, type Seat } from '../shared/seats';
import type { Question } from './ai';
import { DecisionClock, type Asked } from './clock';
import type { HandNotes, Maker } from './match-log';
import { eventsOf, type HandEvent } from './match-report';

export type PlayOutcome = 'applied' | 'stale' | 'illegal';

export class Table {
  private state: MatchState;
  private readonly clock: DecisionClock;
  private notes: HandNotes;
  private reported = false;
  /** What everybody saw of this hand, and what each seat has drawn. Only for AI seats: a window keeps what it needs. */
  private events: HandEvent[] = [];
  private draws: TileId[][] = [];
  /** The latest choice of each seat that the clock has made. */
  private readonly missed: ({ decision: number; action: Action } | null)[] = SEATS.map(() => null);

  /** `onDealOver` hears of each deal once: when its hand ends, or when the table closes before that. */
  constructor(
    options: MatchOptions,
    now: number,
    private readonly onDealOver: (state: MatchState, notes: HandNotes) => void = () => {},
    timeLimit?: TimeLimit,
  ) {
    this.clock = new DecisionClock(timeLimit);
    this.state = createMatch(options);
    this.notes = this.newNotes(now);
    this.watch(null);
    this.clock.update(this.asked(), now);
  }

  private newNotes(now: number): HandNotes {
    return { dealtAt: now, bets: this.state.bets, actions: [] };
  }

  /**
   * Apply a player's answer. `decision` must be the seat's open decision, so an answer to an earlier one, a repeat, or a
   * click that comes after the timeout changes nothing. Neither does one for a discard that the server makes itself.
   */
  play(seat: Seat, decision: number, action: Action, now: number, by: Maker = 'player'): PlayOutcome {
    this.expire(now);
    if (!isPending(this.state.step, seat) || this.state.decisions[seat] !== decision) return 'stale';
    if (forcedDiscard(this.state, seat)) return 'stale';
    try {
      this.advance(seat, action, now, by);
      return 'applied';
    } catch (error) {
      if (error instanceof IllegalAction) return 'illegal';
      throw error;
    }
  }

  /** Act for every seat whose time is up. Returns whether anything changed. */
  expire(now: number): boolean {
    let changed = false;
    for (let first = this.clock.first(); first && first.at <= now; first = this.clock.first()) {
      const { seat } = first;
      const by = forcedDiscard(this.state, seat) ? 'riichi' : 'clock';
      const action = timeoutAction(this.state, seat)!;
      if (by === 'clock' && action.type !== 'continue') this.missed[seat] = { decision: this.state.decisions[seat]!, action };
      this.advance(seat, action, now, by);
      changed = true;
    }
    return changed;
  }

  /** The open choice of an AI seat and until when it has time for it, or null. */
  question(seat: Seat): (Question & { deadline: number }) | null {
    if (this.state.result) return null;
    const view = viewFor(this.state, seat);
    return view.decision && { view, events: [...this.events], draws: [...this.draws[seat]!], deadline: this.clock.view(seat)!.deadline };
  }

  /** An AI had no answer for its decision, so the seat does what the clock would do. */
  giveUp(seat: Seat, decision: number, now: number): void {
    const action = timeoutAction(this.state, seat);
    if (action) this.play(seat, decision, action, now, 'clock');
  }

  /** Go on from a result without waiting. */
  leaveResult(seat: Seat, now: number): void {
    if (this.state.step.type === 'result' && isPending(this.state.step, seat)) this.advance(seat, { type: 'continue' }, now, 'ai');
  }

  /** What the clock did for this seat, if it has just made that choice. Only for the seat itself. */
  madeByClock(seat: Seat, decision: number): Action | null {
    const missed = this.missed[seat];
    return missed?.decision === decision ? missed.action : null;
  }

  /** The match is finished and everybody has left its last result. */
  get over(): boolean {
    return this.state.step.type === 'over';
  }

  nextDeadline(): number | null {
    return this.clock.first()?.at ?? null;
  }

  view(seat: Seat): TableView {
    const view = viewFor(this.state, seat);
    return { ...view, clock: view.decision && this.clock.view(seat) };
  }

  private advance(seat: Seat, action: Action, now: number, by: Maker): void {
    const { deal, result, events } = this.state;
    const next = applyAction(this.state, seat, action);
    this.state = claimManeman(next);
    // Leaving the result is no longer a part of the hand.
    if (!result) this.notes.actions.push({ seat, ms: this.clock.waited(seat, now), by, action });
    if (this.state.deal !== deal) this.watch(null);
    else if (!result && next.events.no !== events.no) this.watch(action);
    if (this.state !== next) this.notes.actions.push({ seat, ms: 0, by: 'maneman', action: { type: 'maneman' } });
    if (this.state.deal !== deal) {
      this.clock.newHand();
      this.notes = this.newNotes(now);
      this.reported = false;
    }
    if (this.state.result) this.report();
    this.clock.update(this.asked(), now);
  }

  /** Notes the latest events: after an action, or with null after a deal. */
  private watch(action: Action | null): void {
    if (!action) {
      this.events = [];
      this.draws = SEATS.map(() => []);
    }
    for (const event of eventsOf(this.state, action)) {
      this.events.push(event);
      if (event.type === 'draw') this.draws[event.seat]!.push(this.state.seats[event.seat]!.drawn!);
    }
  }

  /** The table is given up, perhaps in the middle of a hand. */
  close(): void {
    this.report();
  }

  private report(): void {
    if (this.reported) return;
    this.reported = true;
    this.onDealOver(this.state, this.notes);
  }

  private asked(): (Asked | null)[] {
    const { step, decisions } = this.state;
    return SEATS.map((seat) => {
      if (!isPending(step, seat)) return null;
      const kind = step.type === 'result' ? 'result' : forcedDiscard(this.state, seat) ? 'forced' : 'choice';
      return { id: decisions[seat]!, kind };
    });
  }
}
