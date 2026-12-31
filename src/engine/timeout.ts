/** The answer that a player gets when their time is up. The server gives it, and the window says before what it will be. */
import type { TileId } from './tiles';
import type { Action } from './types';

/**
 * Pass, discard the drawn tile, or discard after a call. After a call it is the last legal ordinary tile in hand order, or
 * the last legal special tile if there is no ordinary one.
 */
export function defaultAction(options: readonly Action[], drawn: TileId | null): Action | null {
  const optional = options.find((action) => action.type === 'pass' || action.type === 'continue');
  if (optional) return optional;
  const discards = options.filter((action) => action.type === 'discard');
  const isOrdinary = (tile: TileId) => 'abcd'.includes(tile[2]!);
  return (
    discards.find(({ tile }) => tile === drawn) ??
    discards.findLast(({ tile }) => isOrdinary(tile)) ??
    discards.at(-1) ??
    null
  );
}
