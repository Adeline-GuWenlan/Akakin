/** The result of a hand appears in steps. The clock says which of them can be seen, so a late or repeated timer changes nothing. */
import { useEffect, useState } from 'react';
import type { HandResult } from '../../engine/types';
import { RESULT_MS } from '../../shared/protocol';

/** Each winner: first the hand, then what it is worth. */
const HAND_MS = 1_500;
const VALUE_MS = 1_500;
/** A little longer after the last hand, before the payments. */
const LAST_MS = 500;
/** The hands of a draw, before the payments. */
const DRAW_MS = 2_500;

/** How long the amounts take from the payers to the winners, in the last step. */
export const JUMP_MS = 1_000;

/** When each step begins, in milliseconds after the end of the hand. The last one has the payments and the button. */
export function stepTimes({ wins, special }: Pick<HandResult, 'wins' | 'special'>): number[] {
  if (wins.length === 0 && special.length === 0) return [0, DRAW_MS];
  // Special payments have no value to read, so several of them come together.
  const hands = Math.max(1, wins.length);
  const starts = Array.from({ length: hands }, (_, i) => i * (HAND_MS + VALUE_MS));
  return [...starts.flatMap((at) => [at, at + HAND_MS]), hands * (HAND_MS + VALUE_MS) + LAST_MS];
}

/** How many steps have begun. The first is there at once, even if the two clocks differ a little. */
export const stepsAt = (times: readonly number[], elapsed: number): number => Math.max(1, times.filter((at) => at <= elapsed).length);

export interface Steps {
  shown: number;
  /** The amounts are on their way. This is so once at most, and only if the last step has come by itself while the player looked. */
  jumping: boolean;
  showAll: () => void;
}

const wantsNoMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * How many steps this window shows, and a way to go straight to the end. Without a deadline the player has already
 * continued, so there is nothing to wait for. A window in the background shows everything, and so has it when it comes back.
 */
export function useSteps(times: readonly number[], deadline: number | null, offset: number): Steps {
  const total = times.length;
  const elapsed = () => (deadline === null ? Infinity : Date.now() + offset - (deadline - RESULT_MS));
  const now = () => (document.hidden ? total : stepsAt(times, elapsed()));
  const [shown, setShown] = useState(now);
  const [jumping, setJumping] = useState(false);
  const done = shown >= total;
  useEffect(() => {
    if (done) return;
    const update = () => {
      const next = now();
      // What was seen never goes away again, also when a new message corrects the clock.
      setShown((before) => Math.max(before, next));
      if (next >= total && !document.hidden && !wantsNoMotion() && elapsed() < times.at(-1)! + JUMP_MS) setJumping(true);
    };
    const timer = setInterval(update, 100);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  });
  useEffect(() => {
    if (!jumping) return;
    const land = () => setJumping(false);
    const timer = setTimeout(land, JUMP_MS);
    document.addEventListener('visibilitychange', land);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', land);
    };
  }, [jumping]);
  const showAll = () => {
    setShown(total);
    setJumping(false);
  };
  return { shown, jumping, showAll };
}

/** From 0 to 1 while the amounts jump, and 1 whenever they do not. */
export function useJump(jumping: boolean): number {
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (!jumping) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      setPart(Math.min(1, Math.max(0, (now - start) / JUMP_MS)));
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [jumping]);
  return jumping ? part : 1;
}
