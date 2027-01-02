/** Hand shapes: complete hands, waits, and the faces a wild tile may stand for. */
import { RULES } from './scoring/config';
import type { Meld } from './scoring/types';
import {
  AKA_CHUN,
  CHUN,
  FIVES,
  GOLDEN_HATSU,
  KINDS,
  SHIRO_POCCHI,
  isSpecial,
  isTerminalOrHonor,
  kindOf,
  sortTiles,
  type Kind,
  type TileId,
} from './tiles';

/** The number of tiles of each kind. */
export type Counts = number[];

const ALL_KINDS: readonly Kind[] = Array.from({ length: KINDS }, (_, kind) => kind);
const TERMINALS_AND_HONORS = ALL_KINDS.filter(isTerminalOrHonor);
const AKA_CHUN_FACES: readonly Kind[] = [CHUN, ...FIVES];

export function countKinds(tiles: readonly TileId[]): Counts {
  const counts = new Array<number>(KINDS).fill(0);
  for (const tile of tiles) counts[kindOf(tile)]! += 1;
  return counts;
}

export const isClosed = (melds: readonly Meld[]): boolean => melds.every((meld) => meld.type === 'ankan');

// --- Complete hands ---

const SETS = 1;
const SETS_AND_PAIR = 2;
const KNOWN = 4;
/** For each way to hold up to four copies of nine ranks: does it split into sets, or into sets and one pair? */
const suitCache = new Uint8Array(5 ** 9);

function suitShape(counts: Counts, start: number): number {
  let key = 0;
  for (let i = start; i < start + 9; i++) key = key * 5 + counts[i]!;
  if (!suitCache[key]) suitCache[key] = KNOWN | solveSuit(counts.slice(start, start + 9));
  return suitCache[key]!;
}

function solveSuit(c: number[]): number {
  const total = c.reduce((sum, n) => sum + n, 0);
  if (total % 3 === 0) return splitsIntoSets(c) ? SETS : 0;
  if (total % 3 === 1) return 0;
  for (let i = 0; i < 9; i++) {
    if (c[i]! < 2) continue;
    c[i]! -= 2;
    const complete = splitsIntoSets(c);
    c[i]! += 2;
    if (complete) return SETS_AND_PAIR;
  }
  return 0;
}

function splitsIntoSets(c: readonly number[]): boolean {
  const rest = [...c];
  for (let i = 0; i < 9; i++) {
    // Three copies are a triplet or three equal sequences, which use the same tiles.
    const sequences = rest[i]! % 3;
    if (sequences === 0) continue;
    if (i > 6 || rest[i + 1]! < sequences || rest[i + 2]! < sequences) return false;
    rest[i + 1]! -= sequences;
    rest[i + 2]! -= sequences;
  }
  return true;
}

/** The number of pairs that are left when each suit and the honors split into sets and at most one pair, or NaN. */
function pairsBesideSets(counts: Counts): number {
  let pairs = 0;
  for (const start of [0, 9, 18]) {
    const shape = suitShape(counts, start);
    if (shape & SETS_AND_PAIR) pairs += 1;
    else if (!(shape & SETS)) return NaN;
  }
  for (let kind = 27; kind < KINDS; kind++) {
    if (counts[kind] === 2) pairs += 1;
    else if (counts[kind] !== 0 && counts[kind] !== 3) return NaN;
  }
  return pairs;
}

/** Sets and one pair. The number of sets follows from the number of tiles. */
export const isStandardShape = (counts: Counts): boolean => pairsBesideSets(counts) === 1;

export function isSevenPairs(counts: Counts): boolean {
  let pairs = 0;
  for (const n of counts) {
    if (n % 2 === 1 || (n === 4 && !RULES.kansaiChiitoi)) return false;
    pairs += n / 2;
  }
  return pairs === 7;
}

export function isThirteenOrphans(counts: Counts): boolean {
  let total = 0;
  for (const kind of TERMINALS_AND_HONORS) {
    if (counts[kind] === 0) return false;
    total += counts[kind]!;
  }
  return total === 14;
}

/** `counts` holds the 14 tiles less three for each meld. */
export const isComplete = (counts: Counts, melds: readonly Meld[]): boolean =>
  isStandardShape(counts) || (melds.length === 0 && (isSevenPairs(counts) || isThirteenOrphans(counts)));

// --- Waits and wild tiles ---

/** One reading of the concealed tiles. Only a held Aka Chun can be read in more than one way. */
export interface Reading {
  counts: Counts;
  /** The face of a held Aka Chun, or null if the hand does not hold it. */
  akaChunAs: Kind | null;
}

export function readings(concealed: readonly TileId[]): Reading[] {
  const counts = countKinds(concealed);
  if (!concealed.includes(AKA_CHUN)) return [{ counts, akaChunAs: null }];
  return AKA_CHUN_FACES.map((face) => {
    const read = [...counts];
    read[CHUN]! -= 1;
    read[face]! += 1;
    return { counts: read, akaChunAs: face };
  });
}

/** A way to complete the hand: the reading of the held tiles, and the face of the winning tile. */
export interface Completion {
  akaChunAs: Kind | null;
  winAs: Kind;
  /** The concealed part including the winning tile. */
  counts: Counts;
}

/**
 * Every completion by one of `faces`. A complete hand never has five tiles of one kind, whether by wild tiles or by
 * waiting for a fifth copy.
 */
function completions(
  concealed: readonly TileId[],
  melds: readonly Meld[],
  faces: readonly Kind[],
  complete: (counts: Counts) => boolean = (counts) => isComplete(counts, melds),
): Completion[] {
  const melded = countKinds(melds.flatMap((meld) => meld.tiles));
  const physical = countKinds(concealed);
  const found: Completion[] = [];
  for (const { counts, akaChunAs } of readings(concealed)) {
    if (akaChunAs !== null && counts[akaChunAs]! + melded[akaChunAs]! > 4) continue;
    for (const winAs of faces) {
      if (counts[winAs]! + melded[winAs]! >= 4 || physical[winAs]! + melded[winAs]! >= 4) continue;
      counts[winAs]! += 1;
      if (complete(counts)) found.push({ akaChunAs, winAs, counts: [...counts] });
      counts[winAs]! -= 1;
    }
  }
  return found;
}

/** Every kind that completes the hand, whether or not the result has a yaku. Empty when the hand is not tenpai. */
export const waits = (concealed: readonly TileId[], melds: readonly Meld[]): Kind[] => winningKinds(completions(concealed, melds, ALL_KINDS));

const winningKinds = (found: readonly Completion[]): Kind[] => [...new Set(found.map((c) => c.winAs))].sort((a, b) => a - b);

export const waitsFor = (concealed: readonly TileId[], melds: readonly Meld[], kind: Kind): boolean =>
  completions(concealed, melds, [kind]).length > 0;

/**
 * What everybody can read from the tiles that an Open Riichi shows and its closed kans, and from nothing else. The hidden tiles
 * are sets and at most one pair, and take no part in the wait. All tiles can also be pairs, for Seven Pairs. That is so if the
 * shown tiles wait for nothing otherwise, or if fewer of them would have been enough to show what else they wait for.
 */
export function shownWaits(shown: readonly TileId[], melds: readonly Meld[]): Kind[] {
  const hidden = 13 - 3 * melds.length - shown.length;
  if (hidden === 0) return waits(shown, melds);
  // The pair is hidden if two tiles more than some sets are.
  const pairs = [1, NaN, 0][hidden % 3]!;
  const plain = completions(shown, melds, ALL_KINDS, (counts) => pairsBesideSets(counts) === pairs);
  if (melds.length > 0) return winningKinds(plain);
  const paired = completions(shown, melds, ALL_KINDS, onlyPairs);
  const read = winningKinds(plain);
  if (read.length === 0) return winningKinds(paired);
  if (paired.every((way) => read.includes(way.winAs))) return read;
  const same = (some: readonly Kind[]) => some.length === read.length && some.every((kind) => read.includes(kind));
  const faces = [...new Set(plain.map((way) => way.akaChunAs))];
  for (let part = 1; part < (1 << shown.length) - 1; part++) {
    const rest = shown.filter((_, i) => !(part & (1 << i)));
    if (!faces.some((face) => pairsBesideSets(countAs(rest, face)) <= 1)) continue;
    const explained = plain.filter(({ akaChunAs, counts }) => {
      const others = countAs(rest, akaChunAs);
      return pairsBesideSets(others) + pairsBesideSets(counts.map((n, kind) => n - others[kind]!)) === pairs;
    });
    const fewer = shown.filter((_, i) => part & (1 << i));
    if (same(winningKinds(explained)) && same(shownWaits(fewer, melds))) return winningKinds([...plain, ...paired]);
  }
  return read;
}

/**
 * What an Open Riichi shows: the fewest concealed tiles from which everybody can tell every tile that it can win on, in hand
 * order. So `shownWaits` of them are the waits. It may find one more kind if the player holds all four, as nobody can discard
 * that. The tiles explain each wait without the hidden ones, which are complete by themselves: sets and at most one pair, or
 * only pairs for Seven Pairs. Among equally small parts it is the one with the fewest special tiles, and then the one whose
 * last tile comes first. Ordinary copies of a kind go before special ones. If no part is enough, all tiles are shown.
 */
export function shownTiles(concealed: readonly TileId[], melds: readonly Meld[]): TileId[] {
  const ways = completions(concealed, melds, ALL_KINDS);
  const wanted = new Set(ways.map((way) => way.winAs));
  const held = countKinds(concealed);
  const tells = (shown: readonly TileId[]): boolean => {
    const read = shownWaits(shown, melds);
    return [...wanted].every((kind) => read.includes(kind)) && read.every((kind) => wanted.has(kind) || held[kind] === 4);
  };
  const faces = [...new Set(ways.map((way) => way.akaChunAs))];
  const ordinary = sortTiles(concealed.filter((tile) => !isSpecial(tile)));
  const tiles = [...ordinary, ...sortTiles(concealed.filter(isSpecial))];
  // The copy of the same kind that has to be shown first. The Aka Chun can be more than a Chun, so it stands alone.
  const before = tiles.map((tile, i) => (tile === AKA_CHUN ? -1 : tiles.findLastIndex((t, j) => j < i && kindOf(t) === kindOf(tile))));
  for (let size = 1; size < tiles.length; size++) {
    let best: TileId[] | null = null;
    let fewest = Infinity;
    // Each bit of `part` is a shown tile.
    for (let part = 1; part < 1 << tiles.length; part++) {
      if (bitsIn(part) !== size || bitsIn(part >> ordinary.length) >= fewest) continue;
      if (before.some((first, i) => part & (1 << i) && first >= 0 && !(part & (1 << first)))) continue;
      const hidden = tiles.filter((_, i) => !(part & (1 << i)));
      // Most parts leave something that is not complete, which is quick to see.
      if (!faces.some((face) => isRest(countAs(hidden, face)))) continue;
      if (new Set(ways.filter((way) => explains(way, hidden)).map((way) => way.winAs)).size < wanted.size) continue;
      const shown = tiles.filter((_, i) => part & (1 << i));
      if (!tells(shown)) continue;
      best = shown;
      fewest = bitsIn(part >> ordinary.length);
    }
    if (best) return sortTiles(best);
  }
  return sortTiles(tiles);
}

function bitsIn(n: number): number {
  let bits = 0;
  for (; n > 0; n &= n - 1) bits += 1;
  return bits;
}

const onlyPairs = (counts: Counts): boolean => counts.every((n) => n % 2 === 0);

const isRest = (counts: Counts): boolean => onlyPairs(counts) || pairsBesideSets(counts) <= 1;

/** The kinds of these tiles if an Aka Chun among them is `akaChunAs`. */
function countAs(tiles: readonly TileId[], akaChunAs: Kind | null): Counts {
  const counts = countKinds(tiles);
  if (tiles.includes(AKA_CHUN)) {
    counts[CHUN]! -= 1;
    counts[akaChunAs!]! += 1;
  }
  return counts;
}

/** Whether this completion needs nothing from the hidden tiles, because they are complete without the others. */
function explains({ akaChunAs, counts }: Completion, hidden: readonly TileId[]): boolean {
  if (isThirteenOrphans(counts)) return hidden.length === 0;
  const rest = countAs(hidden, akaChunAs);
  if (isSevenPairs(counts) && onlyPairs(rest)) return true;
  return pairsBesideSets(rest) + pairsBesideSets(counts.map((n, kind) => n - rest[kind]!)) === 1;
}

interface WinningTile {
  melds: readonly Meld[];
  winningTile: TileId;
  method: 'tsumo' | 'ron';
  riichi: object | null;
}

/** The faces a tile can win as, its own first. A tile taken from another player only ever has its own face. */
export function winningFaces({ melds, winningTile: tile, method, riichi }: WinningTile): readonly Kind[] {
  const own = kindOf(tile);
  if (method === 'ron') return [own];
  if (tile === AKA_CHUN) return AKA_CHUN_FACES;
  const closed = isClosed(melds);
  const wild =
    (tile === SHIRO_POCCHI && closed && (riichi !== null || !RULES.shiroPocchiNeedsRiichi)) ||
    (tile === GOLDEN_HATSU && !closed);
  return wild ? [own, ...ALL_KINDS.filter((kind) => kind !== own)] : [own];
}

/** Every legal way in which `winningTile` completes the hand. Scoring picks the best one. */
export const winningCompletions = (win: WinningTile & { concealed: readonly TileId[] }): Completion[] =>
  completions(win.concealed, win.melds, winningFaces(win));

/**
 * After riichi, a closed kan must leave the waits alone, and its three held tiles must be a triplet in every completed
 * hand. `concealed` is the hand without the drawn fourth tile.
 */
export function kanKeepsRiichiHand(concealed: readonly TileId[], melds: readonly Meld[], kan: Meld): boolean {
  const kind = kindOf(kan.tiles[0]!);
  const before = completions(concealed, melds, ALL_KINDS);
  for (const { counts, akaChunAs } of before) {
    if (kind === CHUN && akaChunAs !== null && akaChunAs !== CHUN) return false;
    if (counts[kind] !== 3 || sequenceFits(counts, kind)) return false;
  }
  const after = waits(concealed.filter((tile) => !kan.tiles.includes(tile)), [...melds, kan]);
  const waitsBefore = new Set(before.map((c) => c.winAs));
  return after.length === waitsBefore.size && after.every((wait) => waitsBefore.has(wait));
}

/** Whether some split of the complete hand uses `kind` in a sequence. */
function sequenceFits(counts: Counts, kind: Kind): boolean {
  if (kind >= 27) return false;
  for (let first = kind - 2; first <= kind; first++) {
    if (first < 0 || Math.floor(first / 9) !== Math.floor(kind / 9) || first % 9 > 6) continue;
    const rest = [...counts];
    for (const k of [first, first + 1, first + 2]) rest[k]! -= 1;
    if (rest.every((n) => n >= 0) && isStandardShape(rest)) return true;
  }
  return false;
}
