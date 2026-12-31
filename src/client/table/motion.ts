/** How a tile moves: where it is at each moment between two places. Nothing here knows about the page or the game. */
import type { Position } from '../../shared/seats';

/** Where a tile lies, in pixels of the table. */
export interface Place {
  x: number;
  y: number;
  /** Its short side */
  w: number;
  /** Its long side, as a part of that of a whole tile. The thin backs on a phone have less than 1. */
  flat: number;
  /** How far the tile is turned, and the player in front of whom it lies. They differ for a tile that lies sideways. */
  turn: number;
  down: number;
}

/** A place in the air. `z` goes from 0, on the table, to 1. */
export interface Aloft extends Place {
  z: number;
  alpha: number;
  /** From 0, its back, to 1, its face */
  open: number;
}

/** In milliseconds. The owner chose the calm speed. */
export const TIMES = { draw: 300, discard: 440, call: 580, riichi: 500, stick: 400 };

export const TURN: Record<Position, number> = { bottom: 0, right: -90, top: 180, left: 90 };

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The short way round */
const near = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The same curve as `cubic-bezier()` in a style */
function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const on = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let low = 0, high = 1;
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2;
      if (on(x1, x2, middle) < x) low = middle;
      else high = middle;
    }
    return on(y1, y2, (low + high) / 2);
  };
}
/** Heavy: it starts from rest, glides, and comes to rest. */
const glide = bezier(0.38, 0, 0.16, 1);
const CLOSE = [0.35, 0, 0.2, 1] as const;
const close = bezier(...CLOSE);
/** Up at once, down at the end: the tile is over its place before it is put down. */
const height = (p: number) => smooth(0, 0.3, p) * (1 - clamp((p - 0.68) / 0.32) ** 1.7);

export interface Way {
  /** Who moves the tile. It bends towards the table first, seen from there. */
  side: Position;
  lift?: number;
  bend?: number;
  arrive?: number;
  /** The part of the time in which it turns */
  turning?: readonly [number, number];
  /** Which side is up at the start and at the end */
  open?: readonly [number, number];
}

/** From the hand to the river, or into a meld: one tile through the air. `p` goes from 0 to 1. */
export function flight(from: Place, to: Place, { side, lift = 1, bend = 0.42, arrive = 0.16, turning = [0.1, 0.7], open = [1, 1] }: Way): (p: number) => Aloft {
  const [nx, ny] = [Math.sin(rad(TURN[side])), -Math.cos(rad(TURN[side]))];
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const a = { x: from.x + nx * far * bend, y: from.y + ny * far * bend };
  const b = { x: to.x - nx * far * arrive, y: to.y - ny * far * arrive };
  const [turn, down] = [near(to.turn - from.turn), near(to.down - from.down)];
  return (p) => {
    const e = glide(p);
    const along = (k: 'x' | 'y') => (1 - e) ** 3 * from[k] + 3 * (1 - e) ** 2 * e * a[k] + 3 * (1 - e) * e * e * b[k] + e ** 3 * to[k];
    const left = 1 - smooth(turning[0], turning[1], p);
    const shown = lerp(open[0], open[1], smooth(0.02, 0.5, p));
    const flips = open[0] !== open[1];
    const flat = flips ? (Math.abs(shown - open[0]) < 0.5 ? from.flat : to.flat) * Math.max(0.07, Math.abs(Math.cos(Math.PI * shown))) : lerp(from.flat, to.flat, e);
    return { x: along('x'), y: along('y'), w: lerp(from.w, to.w, e), flat, turn: to.turn - turn * left, down: to.down - down * left, z: height(p) * lift, alpha: 1, open: shown };
  };
}

/** Out of nowhere, a little further into the table than its place: a drawn tile. With a distance below 0 it comes from its player, like a stick. */
export function arrival(to: Place, far: number, landing = 0.25): (p: number) => Aloft {
  const [nx, ny] = [Math.sin(rad(to.down)), -Math.cos(rad(to.down))];
  return (p) => {
    const left = far * (1 - glide(p));
    return { ...to, x: to.x + nx * left, y: to.y + ny * left, z: 1 - clamp((p - landing) / (1 - landing)) ** 1.8, alpha: smooth(0, 0.35, p), open: 1 };
  };
}

// --- The same as keyframes ---

/** Between two of them everything goes in a straight line. That is 20 to 30 milliseconds, and cannot be seen. */
const STEPS = 20;
export type Path = readonly Aloft[];
/** Worked out once, because the tile, its other side and its shadow all follow it. */
export const pathOf = (at: (p: number) => Aloft): Path => Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS));
const frames = (at: (p: number) => Keyframe): Keyframe[] => Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS));

const put = (x: number, y: number, turn: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg)`;

/** A copy that has the size of its target, so that it lands without a jump. Of its two sides only the upper one is seen. */
export const copyFrames = (path: Path, size: number, side: 'face' | 'back' | 'stick'): Keyframe[] =>
  path.map(({ x, y, w, flat, turn, z, alpha, open }) => {
    const seen = side === 'stick' || (side === 'face') === open > 0.5;
    const scale = (w / size) * (1 + (side === 'stick' ? 0.08 : 0.1) * z);
    return { transform: `${put(x, y, turn)} scale(${scale}) scaleY(${side === 'stick' ? 1 : flat})`, opacity: seen ? alpha : 0 };
  });

/** The lower edge of a tile is always the one towards its player, also while it turns. */
export const edgeFrames = (path: Path, size: number, side: 'face' | 'back'): Keyframe[] =>
  path.map(({ turn, down }) => {
    const a = rad(down - turn);
    const [line, edge] = side === 'face' ? ['#5d5747', '#c3b68f'] : ['#4a2f0c', '#eee3c4'];
    return { boxShadow: `0 0 0 0.5px ${line}, ${-Math.sin(a) * size * 0.06}px ${Math.cos(a) * size * 0.06}px 0 ${edge}` };
  });

/** The shadow on the table. `unit` is smaller on a phone. */
export const shadeFrames = (path: Path, size: number, unit: number, dark = 0.62): Keyframe[] =>
  path.map(({ x, y, w, flat, turn, z, alpha }) => ({
    transform: `${put(x + 3 * z * unit, y + 17 * z * unit, turn)} scale(${(w / size) * (1 + 0.1 * z) * 0.98}) scaleY(${flat})`,
    filter: `blur(${(1 + 7 * z) * unit}px)`,
    opacity: (dark - 0.2 * z) * alpha * smooth(0, 0.12, z),
  }));

/** The gold line of the latest discard comes on at landing. */
export const GOLD: Keyframe[] = [{ opacity: 0 }, { opacity: 0, offset: 0.75, easing: 'ease-in-out' }, { opacity: 1 }];

/** What an element itself does that comes to `to`. It adds to its own transform, so that a tile can be raised meanwhile. */
export const comeFrames = (path: Path, to: Place): Keyframe[] =>
  path.map((here) => {
    const [x, y] = seenBy(to.down, here.x - to.x, here.y - to.y);
    return { transform: `translate(${x}px, ${y}px) scale(${1 + 0.1 * here.z})` };
  });
export const FADE: Keyframe[] = [{ opacity: 0, easing: 'ease-in-out' }, { opacity: 1, offset: 0.35 }, { opacity: 1 }];

/** Closing up: from where it was to where it is. `over` is the height at which it passes over the others. */
export const closeFrames = (from: Place, to: Place, over: number): Keyframe[] => {
  const [x, y] = seenBy(to.down, from.x - to.x, from.y - to.y);
  if (over === 0) return [{ transform: `translate(${x}px, ${y}px) scale(${from.w / to.w})`, easing: `cubic-bezier(${CLOSE.join()})` }, { transform: 'translate(0px, 0px) scale(1)' }];
  return frames((p) => {
    const q = close(p);
    return { transform: `translate(${x * (1 - q)}px, ${y * (1 - q) - over * Math.sin(Math.PI * q)}px) scale(${lerp(from.w / to.w, 1, q)})` };
  });
};

/** A distance on the table as somebody sees it who sits there */
function seenBy(down: number, x: number, y: number): [number, number] {
  const a = rad(down);
  return [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];
}
