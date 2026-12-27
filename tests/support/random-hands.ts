/** Seeded complete hands of all kinds, with special and wild tiles, for comparing two scoring calculators. */
import { SEATS, type Seat } from '../../src/shared/seats';
import type { Meld, WinContext } from '../../src/engine/scoring/types';
import { TILES, isSpecial, kindOf, type Kind, type TileId } from '../../src/engine/tiles';
import type { Random } from './players';

const NUMBERS = Array.from({ length: 27 }, (_, kind) => kind);
const HONORS = [27, 28, 29, 30, 31, 32, 33];
const suit = (start: number) => NUMBERS.slice(start, start + 9);
/** Kinds to build hands from. Narrow pools make the rare yaku common enough to test. */
const POOLS: Kind[][] = [
  [...NUMBERS, ...HONORS],
  NUMBERS,
  NUMBERS.filter((kind) => kind % 9 > 0 && kind % 9 < 8),
  ...[0, 9, 18].map((start) => [...suit(start), ...HONORS]),
  ...[0, 9, 18].map(suit),
  NUMBERS.filter((kind) => [0, 1, 2, 6, 7, 8].includes(kind % 9)),
  [0, 8, 9, 17, 18, 26, ...HONORS],
  [0, 8, 9, 17, 18, 26],
  HONORS,
  [27, 28, 29, 30, 1],
  [31, 32, 33, 1, 2, 3],
  [19, 20, 21, 23, 25, 32],
  [2, 3, 4, 11, 12, 13, 20, 21, 22, 31, 33],
  [4, 5, 6, 13, 14, 15, 22, 23, 24, 30, 32],
];
const ORPHANS = [0, 8, 9, 17, 18, 26, ...HONORS];

export interface Options {
  /** Without special tiles no tile is wild, and only the standard rules matter. */
  special: boolean;
}

export function randomWin(random: Random, { special }: Options): WinContext {
  for (;;) {
    const win = attempt(random, special);
    if (win) return win;
  }
}

function attempt(random: Random, special: boolean): WinContext | null {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const chance = (p: number) => random() < p;
  const pool = pick(POOLS);

  // Kinds first: groups of three, a pair, and perhaps a fourth tile for a kan.
  const groups: Kind[][] = [];
  const shape = random();
  const stars = special && chance(0.04);
  if (stars) {
    // 345 in each suit has room for all red threes and fives, 567 for all gold fives and sevens.
    const [start, triplet, pair] = pick([[2, 31, 33], [4, 30, 32]] as const);
    groups.push(...[0, 9, 18].map((n) => [n + start, n + start + 1, n + start + 2]));
    groups.push(chance(0.7) ? [triplet, triplet, triplet] : [start, start + 1, start + 2], [pair, pair]);
  } else if (shape < 0.05) {
    groups.push([...ORPHANS, pick(ORPHANS)]);
  } else if (shape < 0.08) {
    const start = pick([0, 9, 18]);
    groups.push([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, pick([0, 1, 2, 3, 4, 5, 6, 7, 8])].map((n) => start + n));
  } else if (shape < 0.18) {
    for (let i = 0; i < 7; i++) groups.push(Array<Kind>(2).fill(pick(pool)));
  } else {
    const runs = pool.filter((k) => k < 27 && k % 9 <= 6 && pool.includes(k + 1) && pool.includes(k + 2));
    const likesRuns = random();
    for (let i = 0; i < 4; i++) {
      const kind = pick(pool);
      const run = runs.length > 0 && chance(likesRuns) ? pick(runs) : null;
      // Repeating a sequence, or moving it to another suit, gives the double and triple sequences.
      const before = groups.at(-1);
      if (run !== null && before && before[0] !== before[1] && chance(0.3)) {
        groups.push(chance(0.5) ? [...before] : before.map((k) => (k + 9) % 27));
      } else if (run !== null) groups.push([run, run + 1, run + 2]);
      else if (before && before[0] === before[1] && before[0]! < 27 && chance(0.3)) groups.push(before.map((k) => (k + 9) % 27));
      else groups.push([kind, kind, kind]);
    }
    groups.push(Array<Kind>(2).fill(pick(pool)));
  }

  // Then physical tiles.
  const free = new Set<TileId>(TILES.filter((tile) => special || !isSpecial(tile)));
  const likesSpecial = stars ? 0.95 : random();
  const draw = (kind: Kind): TileId | null => {
    const left = [...free].filter((tile) => kindOf(tile) === kind);
    if (left.length === 0) return null;
    const rare = left.filter(isSpecial);
    const tile = pick(rare.length > 0 && chance(likesSpecial) ? rare : left);
    free.delete(tile);
    return tile;
  };

  const sets = groups.length === 5;
  const calls = sets && chance(0.6) ? Math.floor(random() * 5) : 0;
  const closedOnly = chance(0.25);
  const likesKans = chance(0.3) ? 0.9 : 0.15;
  const seat = pick(SEATS);
  const from = () => pick(SEATS.filter((s) => s !== seat));
  const melds: Meld[] = [];
  const concealed: TileId[] = [];
  for (const [i, group] of groups.entries()) {
    const triplet = group[0] === group[1];
    const melded = i < calls && (triplet || !closedOnly);
    const kan = melded && triplet && (closedOnly || chance(likesKans));
    const tiles = [...group, ...(kan ? [group[0]!] : [])].map(draw);
    if (tiles.some((tile) => tile === null)) return null;
    if (!melded) {
      concealed.push(...(tiles as TileId[]));
      continue;
    }
    const type = kan ? (closedOnly ? 'ankan' : pick(['ankan', 'daiminkan', 'kakan'] as const)) : triplet ? 'pon' : 'chi';
    const closed = type === 'ankan';
    melds.push({ type, tiles: tiles as TileId[], called: closed ? null : (tiles[0] as TileId), from: closed ? null : from() });
  }

  const winning = pick(concealed);
  const rest = concealed.filter((tile) => tile !== winning);
  const isClosed = melds.every((meld) => meld.type === 'ankan');
  const method = chance(0.5) ? 'tsumo' : 'ron';
  let winningTile = winning;
  if (special) {
    // Put a wild tile where it can stand for the tile it replaces.
    const five = rest.findIndex((tile) => [4, 13, 22].includes(kindOf(tile)));
    if (five >= 0 && free.has('7zr') && chance(0.5)) {
      free.delete('7zr');
      rest[five] = '7zr';
    }
    const wild = isClosed ? '5zr' : '6zg';
    if (method === 'tsumo' && free.has(wild) && chance(0.4)) winningTile = wild;
    else if (method === 'tsumo' && [4, 13, 22].includes(kindOf(winning)) && free.has('7zr') && chance(0.4)) winningTile = '7zr';
  }

  const kans = melds.filter((meld) => meld.tiles.length === 4).length;
  const riichi = isClosed && chance(0.5);
  const open = riichi && special && chance(0.4);
  const rinshan = method === 'tsumo' && kans > 0 && chance(0.3);
  const chankan = method === 'ron' && chance(0.05);
  const indicators = (n: number) => Array.from({ length: n }, () => pick(TILES));
  const roundWinds = special ? pick([[27, 29], [28, 30]]) : [pick([27, 28])];
  const dealer = pick(SEATS);
  return {
    seat,
    dealer,
    seatWind: 27 + ((seat - dealer + 4) % 4),
    roundWinds,
    concealed: rest,
    melds,
    winningTile,
    method,
    from: method === 'ron' ? (from() as Seat) : null,
    riichi: riichi ? { open, double: chance(0.2), ippatsu: !rinshan && chance(0.3) } : null,
    discarderInRiichi: chance(0.5),
    rinshan,
    chankan,
    lastTile: !rinshan && !chankan && chance(0.05),
    firstTurn: method === 'tsumo' && melds.length === 0 && !riichi && chance(0.05),
    doraIndicators: indicators(1 + kans),
    uraIndicators: riichi ? indicators(1 + kans) : [],
  };
}
