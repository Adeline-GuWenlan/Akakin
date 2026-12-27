import type { Discard } from '../../engine/types';
import type { TileId } from '../../engine/tiles';

export interface RiverTile {
  tile: TileId;
  sideways: boolean;
}

/**
 * The discards that still lie in front of a player. A called tile has gone to a meld, and the next discard takes its place.
 * If the sideways tile of a riichi was called, the next one that stays lies sideways instead.
 */
export function lying(discards: readonly Discard[]): RiverTile[] {
  const river: RiverTile[] = [];
  let owed = false;
  for (const { tile, riichi, calledBy } of discards) {
    const sideways: boolean = riichi || owed;
    owed = sideways && calledBy !== null;
    if (calledBy === null) river.push({ tile, sideways });
  }
  return river;
}

/** Every discard in order, called ones too. Maneman and Nagashi Mangan are about these. */
export const discarded = (discards: readonly Discard[]): RiverTile[] =>
  discards.map(({ tile, riichi }) => ({ tile, sideways: riichi }));
