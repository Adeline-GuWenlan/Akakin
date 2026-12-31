import type { TimeSource } from '../../src/server/clock';

/** Time that moves only when a test moves it. Timers run in order, at the moment they are due. */
export class FakeTime implements TimeSource {
  private time = 1_000_000;
  private timers: { at: number; run: () => void }[] = [];

  now = () => this.time;

  schedule(run: () => void, ms: number) {
    const timer = { at: this.time + ms, run };
    this.timers.push(timer);
    return () => void (this.timers = this.timers.filter((t) => t !== timer));
  }

  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const due = this.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.time = Math.max(this.time, due.at);
      due.run();
    }
    this.time = end;
  }

  /** Let time pass until the next timer has run, and not longer. */
  advanceToNext(): void {
    const next = Math.min(...this.timers.map((t) => t.at));
    if (Number.isFinite(next)) this.advance(next - this.time);
  }

  /** Let time pass without running timers, like a machine that was busy. */
  stall(ms: number): void {
    this.time += ms;
  }
}
