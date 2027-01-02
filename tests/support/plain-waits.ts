/** Waits by brute force on text, to check the engine with. Nothing here uses `shape.ts`. */
import { TILES } from '../../src/engine/tiles';
import type { SeatHand } from '../../src/engine/types';

export const face = (tile: string) => tile.slice(0, 2);
const FACES = [...new Set(TILES.map(face))];
const ORPHANS = FACES.filter((name) => /[19][mps]|z/.test(name));
const count = (names: readonly string[], name: string) => names.filter((n) => n === name).length;
const sorted = (names: readonly string[]) => [...names].sort((a, b) => (a[1]! + a[0]! < b[1]! + b[0]! ? -1 : 1));

const known = new Map<string, boolean>();
/** Take the first tile away as part of a pair, a triplet or a sequence, and go on with the rest. */
function splits(names: string[], paired: boolean): boolean {
  if (names.length === 0) return paired;
  const key = names.join('') + paired;
  const before = known.get(key);
  if (before !== undefined) return before;
  const [first] = names as [string];
  const rank = Number(first[0]);
  const next = (n: number) => `${rank + n}${first[1]}`;
  const without = (parts: string[]) => {
    const rest = [...names];
    for (const part of parts) {
      if (!rest.includes(part)) return null;
      rest.splice(rest.indexOf(part), 1);
    }
    return rest;
  };
  const triplet = without([first, first, first]);
  const pair = paired ? null : without([first, first]);
  const run = first[1] === 'z' || rank > 7 ? null : without([first, next(1), next(2)]);
  const answer = (!!triplet && splits(triplet, paired)) || (!!pair && splits(pair, true)) || (!!run && splits(run, paired));
  known.set(key, answer);
  return answer;
}

/** What everybody sees of a player with an Open Riichi who has discarded. */
export interface Seen {
  shown: readonly string[];
  kans: readonly (readonly string[])[];
  /** How many concealed tiles are not shown. */
  hidden: number;
}

/**
 * What another player can read, and from nothing but this: the real hand is no argument. First for sets. If the player could
 * have shown fewer tiles for that, the others must have a reason, and that is Seven Pairs.
 */
export function readBy(seen: Seen): Set<string> {
  const { shown, kans, hidden } = seen;
  const plain = new Set<string>();
  const paired = new Set<string>();
  for (const [name, all] of completedBy(seen)) {
    if (hidden % 3 !== 1 && splits(all, hidden % 3 === 2)) plain.add(name);
    if (kans.length === 0 && pairs(all)) paired.add(name);
    if (hidden === 0 && kans.length === 0 && ORPHANS.every((n) => all.includes(n)) && all.every((n) => ORPHANS.includes(n))) plain.add(name);
  }
  const both = new Set([...plain, ...paired]);
  if (hidden === 0 || plain.size === 0) return both;
  if (both.size === plain.size) return plain;
  for (let part = 1; part < (1 << shown.length) - 1; part++) {
    const fewer = shown.filter((_, i) => part & (1 << i));
    const rest = shown.filter((_, i) => !(part & (1 << i)));
    const told = [...plain].every((name) => splitsInTwo(name, fewer, rest, seen));
    if (told && same(readBy({ shown: fewer, kans, hidden: hidden + rest.length }), plain)) return both;
  }
  return plain;
}

const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((name) => b.has(name));

/** Each tile that can come to the shown ones, with every face of the Aka Chun. */
function* completedBy({ shown, kans }: Seen): Generator<[name: string, all: string[]]> {
  const melded = kans.flat().map(face);
  for (const as of shown.includes('7zr') ? ['7z', '5m', '5p', '5s'] : ['7z']) {
    const open = shown.map((tile) => (tile === '7zr' ? as : face(tile)));
    if (count([...open, ...melded], as) > 4) continue;
    for (const name of FACES) {
      if (count([...open, ...melded], name) < 4 && count([...shown.map(face), ...melded], name) < 4) yield [name, sorted([...open, name])];
    }
  }
}

/** Whether `fewer` wait for this tile without the help of `rest`, which is complete. */
function splitsInTwo(name: string, fewer: readonly string[], rest: readonly string[], { shown, kans, hidden }: Seen): boolean {
  const melded = kans.flat().map(face);
  return (shown.includes('7zr') ? ['7z', '5m', '5p', '5s'] : ['7z']).some((as) => {
    const read = (tiles: readonly string[]) => tiles.map((tile) => (tile === '7zr' ? as : face(tile)));
    const all = [...read(shown), ...melded];
    if (count(all, as) > 4 || count(all, name) >= 4) return false;
    const [open, others] = [sorted([...read(fewer), name]), sorted(read(rest))];
    if (hidden % 3 === 2) return splits(open, true) && splits(others, true);
    return (splits(open, false) && splits(others, true)) || (splits(open, true) && splits(others, false));
  });
}

const pairs = (names: readonly string[]) => names.every((n) => count(names, n) % 2 === 0);

/** Two parts of a hand that are complete without each other, with one pair in either of them. */
function complete(open: string[], hidden: string[], melds: number): boolean {
  if (splits(hidden, true) && splits(open, false)) return true;
  if (splits(hidden, false) && splits(open, true)) return true;
  if (melds > 0) return false;
  return (pairs(open) && pairs(hidden)) || (hidden.length === 0 && ORPHANS.every((n) => open.includes(n)) && open.every((n) => ORPHANS.includes(n)));
}

/** The waits of the concealed tiles. With `hidden` tiles, only the waits that `concealed` explains without their help. */
export function waitsOf(concealed: readonly string[], melds: SeatHand['melds'], hidden: readonly string[] = []): Set<string> {
  const melded = melds.flatMap((meld) => meld.tiles.map(face));
  const own = [...concealed, ...hidden].map(face).concat(melded);
  const chun = [...concealed, ...hidden].includes('7zr') ? ['7z', '5m', '5p', '5s'] : ['7z'];
  const found = new Set<string>();
  for (const as of chun) {
    const read = (tiles: readonly string[]) => sorted(tiles.map((tile) => (tile === '7zr' ? as : face(tile))));
    const [open, rest] = [read(concealed), read(hidden)];
    const all = [...open, ...rest, ...melded];
    if (count(all, as) > 4) continue;
    if (!splits(rest, true) && !splits(rest, false) && !pairs(rest)) continue;
    for (const name of FACES) {
      if (count(all, name) < 4 && count(own, name) < 4 && complete(sorted([...open, name]), rest, melds.length)) found.add(name);
    }
  }
  return found;
}
