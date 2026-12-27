/** The fixed 20+5 clock. It never reads the time itself: every call gets `now`, so tests need no waiting. */
import type { ClockView } from '../shared/protocol';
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

/** Free time for each decision. */
export const FREE_MS = 5_000;
/** Extra time per seat for a whole hand. */
export const RESERVE_MS = 20_000;
/** A result screen closes by itself after this long, so an absent player cannot stop the match. */
export const RESULT_MS = 30_000;

/** One decision that a seat is asked for. `timed` is false for result screens, which use no reserve. */
export interface Asked {
  id: number;
  timed: boolean;
}

export class DecisionClock {
  private reserve = SEATS.map(() => RESERVE_MS);
  private readonly open: (({ at: number } & Asked) | null)[] = SEATS.map(() => null);

  /** Tell the clock what each seat is asked for now. Finished decisions are charged and new ones start. */
  update(asked: readonly (Asked | null)[], now: number): void {
    for (const seat of SEATS) {
      const running = this.open[seat];
      const current = asked[seat] ?? null;
      if (running && running.id === current?.id) continue;
      if (running?.timed) {
        const used = Math.max(0, now - running.at - FREE_MS);
        this.reserve[seat] = Math.max(0, this.reserve[seat]! - used);
      }
      this.open[seat] = current && { ...current, at: now };
    }
  }

  newHand(): void {
    this.reserve = SEATS.map(() => RESERVE_MS);
  }

  view(seat: Seat): ClockView | null {
    const running = this.open[seat];
    if (!running) return null;
    const reserve = running.timed ? this.reserve[seat]! : 0;
    const freeUntil = running.at + (running.timed ? FREE_MS : RESULT_MS);
    return { freeUntil, deadline: freeUntil + reserve, reserve };
  }

  /** The seat whose time runs out first, if any seat is asked for something. */
  first(): { seat: Seat; deadline: number } | null {
    let first: { seat: Seat; deadline: number } | null = null;
    for (const seat of SEATS) {
      const deadline = this.view(seat)?.deadline;
      if (deadline !== undefined && (!first || deadline < first.deadline)) first = { seat, deadline };
    }
    return first;
  }
}
