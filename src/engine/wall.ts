/**
 * The wall: seeded shuffles and the fixed layout of its 136 places.
 *
 *   0-51     dealt hands, 13 tiles each, starting with the dealer
 *   52-121   the live wall. Each kan moves its last tile into the dead wall, which so stays at 14 tiles
 *   122-125  replacement tiles for kans
 *   126-135  five dora indicators, each followed by the ura indicator beneath it
 */
import { createHash } from 'node:crypto';
import { TILES, type TileId } from './tiles';

export const HAND_SIZE = 13;
export const FIRST_DRAW = 4 * HAND_SIZE;
export const DEAD_WALL = 122;
const INDICATORS = DEAD_WALL + 4;

/** The same seed and deal always give the same wall. SHA-256 keeps the seed unrecoverable from tiles that were seen. */
export function shuffledWall(seed: string, deal: number): TileId[] {
  const random = numbers(`${seed}:${deal}`);
  const wall = [...TILES];
  for (let i = wall.length - 1; i > 0; i--) {
    const j = below(i + 1, random);
    [wall[i], wall[j]] = [wall[j]!, wall[i]!];
  }
  return wall;
}

/**
 * The name of one shuffle, made from the order itself: the same 136 places always give the same id, and another order gives
 * another one. Players see it while they play. It cannot be turned back into tiles: far too many orders are possible.
 */
export function shuffleId(wall: readonly TileId[]): string {
  const digest = createHash('sha256').update(wall.join(' ')).digest('hex');
  return digest.slice(0, 12).replace(/(.{4})(?=.)/g, '$1-');
}

/** An unbiased number from 0 to `limit - 1`. */
function below(limit: number, random: Iterator<number, never>): number {
  const usable = 2 ** 32 - (2 ** 32 % limit);
  for (;;) {
    const { value } = random.next();
    if (value < usable) return value % limit;
  }
}

function* numbers(key: string): Generator<number, never> {
  for (let block = 0; ; block++) {
    const digest = createHash('sha256').update(`${key}:${block}`).digest();
    for (let offset = 0; offset < digest.length; offset += 4) yield digest.readUInt32BE(offset);
  }
}

export const replacementTile = (wall: readonly TileId[], kan: number): TileId => wall[DEAD_WALL + kan]!;

export const doraIndicators = (wall: readonly TileId[], kans: number): TileId[] =>
  Array.from({ length: kans + 1 }, (_, i) => wall[INDICATORS + 2 * i]!);

export const uraIndicators = (wall: readonly TileId[], kans: number): TileId[] =>
  Array.from({ length: kans + 1 }, (_, i) => wall[INDICATORS + 2 * i + 1]!);
