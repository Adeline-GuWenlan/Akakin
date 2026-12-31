/** The clock of a match, with the time that the room has chosen. It never reads the time itself: every call gets `now`, so tests need no waiting. */
import { DEFAULT_TIME, RESULT_MS, RIICHI_DISCARD_MS, type ClockView, type TimeLimit } from '../shared/protocol';
import { SEATS, type Seat } from '../shared/seats';

/** Where the server gets the time and its timers from. */
export interface TimeSource {
  /** Milliseconds since the epoch. */
  now(): number;
  /** Run once after `ms`. Returns a function that cancels it. */
  schedule(run: () => void, ms: number): () => void;
}

export const systemTime: TimeSource = {
  now: Date.now,
  schedule(run, ms) {
    const timer = setTimeout(run, ms);
    timer.unref();
    return () => clearTimeout(timer);
  },
};

/** A choice is open at once, but its time begins to run only after this, so that the way to the player costs nothing. */
export const HEAD_START_MS = 1_000;
/** When the time for a choice is up, its answer still counts for this long. */
export const LAST_CHANCE_MS = 2_000;

/** One decision that a seat is asked for. Only a `choice` uses the reserve, and has something before and after its time. */
export interface Asked {
  id: number;
  /** `forced`: the only possible discard after a riichi, which the server makes itself. */
  kind: 'choice' | 'result' | 'forced';
}

export class DecisionClock {
  /** How long each kind of decision is free. */
  private readonly free: Record<Asked['kind'], number>;
  private readonly fullReserve: number;
  private reserve: number[];
  private readonly open: (({ at: number } & Asked) | null)[] = SEATS.map(() => null);

  constructor({ action, reserve }: TimeLimit = DEFAULT_TIME) {
    this.free = { choice: HEAD_START_MS + action * 1_000, result: RESULT_MS, forced: RIICHI_DISCARD_MS };
    this.fullReserve = reserve * 1_000;
    this.reserve = SEATS.map(() => this.fullReserve);
  }

  /** Tell the clock what each seat is asked for now. Finished decisions are charged and new ones start. */
  update(asked: readonly (Asked | null)[], now: number): void {
    for (const seat of SEATS) {
      const running = this.open[seat];
      const current = asked[seat] ?? null;
      if (running && running.id === current?.id) continue;
      if (running?.kind === 'choice') {
        const used = Math.max(0, now - running.at - this.free.choice);
        this.reserve[seat] = Math.max(0, this.reserve[seat]! - used);
      }
      this.open[seat] = current && { ...current, at: now };
    }
  }

  newHand(): void {
    this.reserve = SEATS.map(() => this.fullReserve);
  }

  view(seat: Seat): ClockView | null {
    const running = this.open[seat];
    if (!running) return null;
    const reserve = running.kind === 'choice' ? this.reserve[seat]! : 0;
    const freeUntil = running.at + this.free[running.kind];
    return { freeUntil, deadline: freeUntil + reserve, reserve };
  }

  /** How long the seat has been asked for its open decision. */
  waited(seat: Seat, now: number): number {
    return Math.max(0, now - (this.open[seat]?.at ?? now));
  }

  /** The seat for which the server has to act first, if any seat is asked for something. No answer counts from `at` on. */
  first(): { seat: Seat; at: number } | null {
    let first: { seat: Seat; at: number } | null = null;
    for (const seat of SEATS) {
      const view = this.view(seat);
      if (!view) continue;
      const at = view.deadline + (this.open[seat]!.kind === 'choice' ? LAST_CHANCE_MS : 0);
      if (!first || at < first.at) first = { seat, at };
    }
    return first;
  }
}
