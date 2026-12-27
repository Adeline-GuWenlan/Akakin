/** Seeded test players. They see only their seat's view, and they pick one of the offered actions. */
import { isHonor, kindOf } from '../../src/engine/tiles';
import type { Action } from '../../src/engine/types';
import type { SeatView } from '../../src/engine/view';

export type Random = () => number;

/** Mulberry32: small and good enough for choosing test moves. */
export function seededRandom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const pick = <T>(items: readonly T[], random: Random): T => items[Math.floor(random() * items.length)]!;

/** Any legal action. Reaches odd states, but hardly ever a win. */
export const chaotic = (view: SeatView, random: Random): Action => pick(view.decision!.actions, random);

/** Collects pairs and neighbours, so that riichi, wins and calls really happen. */
export function sensible(view: SeatView, random: Random): Action {
  const { actions } = view.decision!;
  const of = (...types: Action['type'][]) => actions.filter((action) => types.includes(action.type));
  const chance = (types: Action['type'][], probability: number) => {
    const found = of(...types);
    return found.length > 0 && random() < probability ? pick(found, random) : null;
  };
  const wanted =
    chance(['tsumo', 'ron', 'maneman'], 0.95) ??
    chance(['nine-terminals'], 0.5) ??
    chance(['riichi'], 0.8) ??
    chance(['ankan', 'kakan', 'kan'], 0.6) ??
    chance(['pon', 'chi'], 0.25);
  if (wanted) return wanted;
  const passive = of('pass', 'continue')[0];
  if (passive) return passive;

  const held = [...view.hand, ...(view.drawn ? [view.drawn] : [])].map(kindOf);
  const use = (kind: number) =>
    held.reduce((sum, other) => {
      const distance = Math.abs(other - kind);
      if (distance === 0) return sum + 3;
      const near = !isHonor(kind) && !isHonor(other) && Math.floor(kind / 9) === Math.floor(other / 9);
      return sum + (near && distance <= 2 ? 3 - distance : 0);
    }, random());
  const discards = of('discard').filter((action) => action.type === 'discard');
  return discards.reduce((worst, action) => (use(kindOf(action.tile)) < use(kindOf(worst.tile)) ? action : worst));
}
