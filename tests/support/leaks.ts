/** Which secrets a seat must not see, and a search for them in anything that is sent to it. */
import { heldTiles } from '../../src/engine/legal';
import { kindName, type TileId } from '../../src/engine/tiles';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { DEAD_WALL, doraIndicators } from '../../src/engine/wall';
import type { Seat } from '../../src/shared/seats';
import { face, waitsOf } from './plain-waits';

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

/** The furiten of the player who gets the view, in the only place where it may be. Anywhere else the word is a leak. */
const OWN_FURITEN = /(?<="drawn":(?:null|"\w{3}"),)"furiten":(?:null|\[\d+(?:,\d+)*\]),(?="decision":)/g;

export function checkText(text: string, state: MatchState, seat: Seat): void {
  const known = knownTiles(state, seat);
  for (const tile of tilesIn(text)) {
    if (!known.has(tile as TileId)) throw new Error(`Seat ${seat} is shown the hidden tile ${tile}.`);
  }
  if (text.includes(state.seed)) throw new Error('The seed is in the text.');
  const others = text.replace(OWN_FURITEN, '');
  const word = PRIVATE_WORDS.exec(state.result ? others.replaceAll('"concealed":', '') : others);
  if (word) throw new Error(`Seat ${seat} is shown the private field ${word[0]}.`);
}

export function checkView(state: MatchState, seat: Seat): void {
  const view = viewFor(state, seat);
  const text = JSON.stringify(view);
  checkText(text, state, seat);

  const { concealed, melds, discards, missedWin } = state.seats[seat]!;
  const waits = waitsOf(concealed, melds);
  const furiten = !state.result && waits.size > 0 && (missedWin || discards.some(({ tile }) => waits.has(face(tile))));
  const told = view.furiten?.map(kindName).sort().join() ?? null;
  if (told !== (furiten ? [...waits].sort().join() : null)) throw new Error(`Seat ${seat} is told ${told} about its furiten.`);
  // Byte for byte the same, whether the others have missed a win or not.
  const seats = state.seats.map((hand, other) => (other === seat ? hand : { ...hand, missedWin: !hand.missedWin }));
  if (JSON.stringify(viewFor({ ...state, seats }, seat)) !== text) throw new Error(`Seat ${seat} learns about the furiten of somebody else.`);
}

