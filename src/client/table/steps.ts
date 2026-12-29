/** The result of a hand appears in steps. The clock says which of them can be seen, so a late or repeated timer changes nothing. */
import { useEffect, useState } from 'react';
import type { HandResult } from '../../engine/types';
import { RESULT_MS } from '../../shared/protocol';

/** Each winner: first the hand, then what it is worth. */
const HAND_MS = 1_500;
const VALUE_MS = 1_500;
/** A little longer after the last hand, before the changes on the right. */
const LAST_MS = 500;
/** The hands of a draw, before the payments. */
const DRAW_MS = 2_500;

/** When each step begins, in milliseconds after the end of the hand. The last one has the changes and the button. */
export function stepTimes({ wins, special }: Pick<HandResult, 'wins' | 'special'>): number[] {
  if (wins.length === 0 && special.length === 0) return [0, DRAW_MS];
  // Special payments have no value to read, so several of them come together.
  const hands = Math.max(1, wins.length);
  const starts = Array.from({ length: hands }, (_, i) => i * (HAND_MS + VALUE_MS));
  return [...starts.flatMap((at) => [at, at + HAND_MS]), hands * (HAND_MS + VALUE_MS) + LAST_MS];
}

/** How many steps have begun. The first is there at once, even if the two clocks differ a little. */
export const stepsAt = (times: readonly number[], elapsed: number): number => Math.max(1, times.filter((at) => at <= elapsed).length);

/**
 * How many steps this window shows, and a way to show the rest at once. Without a deadline the player has already
 * continued, so there is nothing to wait for. A window in the background shows everything, and so has it when it comes back.
 */
export function useSteps(times: readonly number[], deadline: number | null, offset: number): [number, () => void] {
  const total = times.length;
  const now = () =>
    deadline === null || document.hidden ? total : stepsAt(times, Date.now() + offset - (deadline - RESULT_MS));
  const [shown, setShown] = useState(now);
  const done = shown >= total;
  useEffect(() => {
    if (done) return;
    // What was seen never goes away again, also when a new message corrects the clock.
    const update = () => setShown((before) => Math.max(before, now()));
    const timer = setInterval(update, 100);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  });
  return [shown, () => setShown(total)];
}
