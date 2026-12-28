/** Which secrets a seat must not see, and a search for them in anything that is sent to it. */
import { heldTiles } from '../../src/engine/legal';
import type { TileId } from '../../src/engine/tiles';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { DEAD_WALL, doraIndicators } from '../../src/engine/wall';
import type { Seat } from '../../src/shared/seats';

/**
 * Tiles that `seat` may know about, worked out from the state and not from the view: its own hand, everything that was
 * laid on the table, the tiles that an Open Riichi shows, and what a result reveals.
 */
export function knownTiles(state: MatchState, seat: Seat): Set<TileId> {
  const known = new Set<TileId>([...heldTiles(state.seats[seat]!), ...doraIndicators(state.wall, state.kans)]);
  for (const hand of state.seats) {
    for (const discard of hand.discards) known.add(discard.tile);
    for (const meld of hand.melds) for (const tile of meld.tiles) known.add(tile);
    if (hand.riichi?.open) for (const tile of hand.riichi.shown!) known.add(tile);
  }
  if (!state.result) return known;
  for (const win of state.result.wins) {
    for (const tile of [...heldTiles(state.seats[win.seat]!), win.winningTile]) known.add(tile);
    const ura = state.seats[win.seat]!.riichi ? state.kans + 1 : 0;
    for (let i = 0; i < ura; i++) known.add(state.wall[DEAD_WALL + 5 + 2 * i]!);
  }
  const reason = state.result.reason;
  if (reason === 'exhaustive' || reason === 'nine-terminals') {
    for (const shown of state.result.shown) for (const tile of heldTiles(state.seats[shown.seat]!)) known.add(tile);
  }
  return known;
}

/** Every tile id anywhere in the text, whatever field it is in. */
export const tilesIn = (text: string): Set<string> => new Set(text.match(/[1-9][mpsz][rgxabcd]/g));

/** Words that belong to the state only. */
const PRIVATE_WORDS = /seed|wall|waits|furiten|missedWin|replies|established|concealed"|options/i;

export function checkText(text: string, state: MatchState, seat: Seat): void {
  const known = knownTiles(state, seat);
  for (const tile of tilesIn(text)) {
    if (!known.has(tile as TileId)) throw new Error(`Seat ${seat} is shown the hidden tile ${tile}.`);
  }
  if (text.includes(state.seed)) throw new Error('The seed is in the text.');
  const word = PRIVATE_WORDS.exec(state.result ? text.replaceAll('"concealed":', '') : text);
  if (word) throw new Error(`Seat ${seat} is shown the private field ${word[0]}.`);
}

export function checkView(state: MatchState, seat: Seat): void {
  checkText(JSON.stringify(viewFor(state, seat)), state, seat);
}

