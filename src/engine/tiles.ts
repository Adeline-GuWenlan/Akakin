/**
 * Tiles. A tile's id is its physical identity: rank, suit and copy, for example `5pr` for the red five of pins.
 * The face that a wildcard stands for is always a separate `Kind` next to the id. It never replaces the id.
 */

/** 0-8 man, 9-17 pin, 18-26 sou, 27-30 East South West North, 31 Haku, 32 Hatsu, 33 Chun. */
export type Kind = number;

type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** `r` red (Aka), `g` gold (Kin), `x` prismatic. `a` to `d` are the ordinary copies. */
type Copy = 'r' | 'g' | 'x' | 'a' | 'b' | 'c' | 'd';
export type TileId = `${Rank}${'m' | 'p' | 's' | 'z'}${Copy}`;

export const KINDS = 34;
export const EAST = 27;
export const SOUTH = 28;
export const WEST = 29;
export const NORTH = 30;
export const HAKU = 31;
export const HATSU = 32;
export const CHUN = 33;
export const FIVES: readonly Kind[] = [4, 13, 22];

export const kindName = (kind: Kind): string => `${(kind % 9) + 1}${'mpsz'[Math.floor(kind / 9)]}`;

/** The 17 special tiles. Each replaces one ordinary copy of its kind. */
const SPECIAL_COPIES: Record<string, string> = {
  ...{ '3m': 'r', '3p': 'r', '3s': 'r' },
  ...{ '5m': 'rg', '5p': 'rgx', '5s': 'rg' },
  ...{ '7m': 'g', '7p': 'g', '7s': 'g' },
  ...{ '4z': 'g', '5z': 'r', '6z': 'g', '7z': 'r' },
};

/** All 136 tiles in hand order: by kind, special copies first. */
export const TILES: readonly TileId[] = Array.from({ length: KINDS }, (_, kind) => {
  const name = kindName(kind);
  return [...(SPECIAL_COPIES[name] ?? ''), ...'abcd'].slice(0, 4).map((copy) => (name + copy) as TileId);
}).flat();

/** Orders every id that a `TileId` can be, also the stand-ins of a training deck: eight places for each kind. */
const INDEX = new Map<string, number>(
  Array.from({ length: KINDS }, (_, kind) => [...'rgxabcd'].map((copy, i) => [kindName(kind) + copy, kind * 8 + i] as const)).flat(),
);
const IN_GAME = new Set<string>(TILES);

/** Whether this is one of the 136 tiles of the game. */
export const isTileId = (text: string): text is TileId => IN_GAME.has(text);
export const kindOf = (tile: TileId): Kind => INDEX.get(tile)! >> 3;
export const compareTiles = (a: TileId, b: TileId): number => INDEX.get(a)! - INDEX.get(b)!;
export const sortTiles = (tiles: readonly TileId[]): TileId[] => [...tiles].sort(compareTiles);

export const isRed = (tile: TileId): boolean => tile[2] === 'r';
export const isGold = (tile: TileId): boolean => tile[2] === 'g';
export const isPrismatic = (tile: TileId): boolean => tile[2] === 'x';
export const isSpecial = (tile: TileId): boolean => 'rgx'.includes(tile[2]!);

export const AKA_CHUN: TileId = '7zr';
export const SHIRO_POCCHI: TileId = '5zr';
export const GOLDEN_HATSU: TileId = '6zg';
export const GOLDEN_PEI: TileId = '4zg';
export const PRISMATIC_5P: TileId = '5px';

/** The special tiles that a training deck makes ordinary. It keeps the red 3s, red 5s, gold 5s and gold 7s. */
export const PLAIN_IN_TRAINING: readonly TileId[] = [AKA_CHUN, SHIRO_POCCHI, GOLDEN_HATSU, GOLDEN_PEI, PRISMATIC_5P];

/** The ordinary copy that takes the place of a special tile in a training deck. No tile of the game has this id. */
export const plainCopy = (special: TileId): TileId => (special.slice(0, 2) + 'dcb'[TILES.indexOf(special) % 4]) as TileId;

/** Ordinary copies of a kind are interchangeable. Special copies are not. */
export const sameVariant = (a: TileId, b: TileId): boolean =>
  a === b || (kindOf(a) === kindOf(b) && !isSpecial(a) && !isSpecial(b));

export const isHonor = (kind: Kind): boolean => kind >= EAST;
export const isWind = (kind: Kind): boolean => kind >= EAST && kind <= NORTH;
export const isTerminalOrHonor = (kind: Kind): boolean => isHonor(kind) || kind % 9 === 0 || kind % 9 === 8;

/** The kind that a dora indicator points to. */
export function doraFrom(indicator: TileId): Kind {
  const kind = kindOf(indicator);
  if (kind < EAST) return kind % 9 === 8 ? kind - 8 : kind + 1;
  if (kind <= NORTH) return kind === NORTH ? EAST : kind + 1;
  return kind === CHUN ? HAKU : kind + 1;
}
