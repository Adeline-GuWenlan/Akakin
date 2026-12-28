/** Which actions a seat may take. What is not allowed is absent, and nothing says why. */
import { SEATS, type Seat } from '../shared/seats';
import { RULES } from './scoring/config';
import { scoreWin } from './scoring/score';
import type { WinContext, WinResult } from './scoring/types';
import { countKinds, isClosed, isThirteenOrphans, kanKeepsRiichiHand, waits, waitsFor } from './shape';
import {
  EAST,
  isTerminalOrHonor,
  kindOf,
  sameVariant,
  sortTiles,
  type Kind,
  type TileId,
} from './tiles';
import type { Action, MatchState, SeatHand, Step } from './types';
import { DEAD_WALL, doraIndicators, uraIndicators } from './wall';

type Claim = Extract<Step, { type: 'claim' }>;
type ClaimedTile = Pick<Claim, 'from' | 'tile' | 'source'>;

/** The tiles left to draw. */
export const remaining = (state: MatchState): number => DEAD_WALL - state.kans - state.drawIndex;

export const heldTiles = (hand: SeatHand): TileId[] => (hand.drawn ? [...hand.concealed, hand.drawn] : hand.concealed);

export const seatWind = (state: MatchState, seat: Seat): Kind => EAST + ((seat - state.dealer + 4) % 4);

/** Every field has to match, and a missing field matches nothing. The order of `tiles` does not matter. */
export function sameAction(a: Action, b: Action): boolean {
  const key = (action: Action) => [
    action.type,
    'tile' in action ? action.tile : null,
    'open' in action ? action.open : null,
    'tiles' in action ? sortTiles(action.tiles).join() : null,
  ];
  return JSON.stringify(key(a)) === JSON.stringify(key(b));
}

// --- On a player's own turn ---

/** `banned` are the kinds that may not be discarded right after a call. */
export function turnOptions(state: MatchState, seat: Seat, draw: 'wall' | 'rinshan' | null, banned: readonly Kind[]) {
  const hand = state.seats[seat]!;
  const { concealed, drawn, melds, riichi } = hand;
  const options: Action[] = [];
  if (drawn) {
    if (scoreTsumo(state, seat, draw)) options.push({ type: 'tsumo' });
    if (isFirstTurn(state, seat) && terminalKinds([...concealed, drawn]) >= 9) options.push({ type: 'nine-terminals' });
    if (canAddKan(state)) options.push(...ownKans(hand, drawn));
  }
  if (riichi) return drawn ? [...options, { type: 'discard', tile: drawn } as const] : options;

  const tiles = heldTiles(hand);
  if (drawn && isClosed(melds) && remaining(state) >= 1) {
    for (const tile of tiles) {
      if (waits(without(tiles, [tile]), melds).length === 0) continue;
      if (state.points[seat]! >= RULES.riichiBet) options.push({ type: 'riichi', tile, open: false });
      options.push({ type: 'riichi', tile, open: true });
    }
  }
  for (const tile of tiles) if (!banned.includes(kindOf(tile))) options.push({ type: 'discard', tile });
  return options;
}

export const isFirstTurn = (state: MatchState, seat: Seat): boolean =>
  !state.interrupted && state.seats[seat]!.discards.length === 0;

const terminalKinds = (tiles: readonly TileId[]) => new Set(tiles.map(kindOf).filter(isTerminalOrHonor)).size;

/** A kan needs a replacement tile, and each one takes a tile from the live wall. */
const canAddKan = (state: MatchState) => state.kans < 4 && remaining(state) >= 1;

function ownKans({ concealed, melds, riichi }: SeatHand, drawn: TileId): Action[] {
  const options: Action[] = [];
  const tiles = [...concealed, drawn];
  for (const [kind, count] of countKinds(tiles).entries()) {
    if (count !== 4) continue;
    const kan = sortTiles(tiles.filter((tile) => kindOf(tile) === kind));
    if (riichi) {
      const meld = { type: 'ankan', tiles: kan, called: null, from: null } as const;
      if (kind !== kindOf(drawn) || !kanKeepsRiichiHand(concealed, melds, meld)) continue;
    }
    options.push({ type: 'ankan', tiles: kan });
  }
  for (const meld of melds) {
    const tile = meld.type === 'pon' && tiles.find((t) => kindOf(t) === kindOf(meld.tiles[0]!));
    if (tile) options.push({ type: 'kakan', tile });
  }
  return options;
}

// --- On another player's tile ---

export function claimOptions(state: MatchState, seat: Seat, claimed: ClaimedTile): Action[] {
  const { from, tile, source } = claimed;
  const hand = state.seats[seat]!;
  const options: Action[] = [];
  if (seat === from) {
    if (source === 'discard' && copiedPlayer(state, seat)) options.push({ type: 'maneman' });
  } else {
    if (canRon(state, seat, claimed)) options.push({ type: 'ron' });
    // The last discard can only be won on.
    if (source === 'discard' && !hand.riichi && remaining(state) >= 1) options.push(...calls(state, seat, from, tile));
  }
  return options.length > 0 ? [...options, { type: 'pass' }] : [];
}

function canRon(state: MatchState, seat: Seat, claimed: ClaimedTile): boolean {
  return completesHand(state, seat, claimed) && !isFuriten(state.seats[seat]!) && !!scoreRon(state, seat, claimed);
}

/** Whether the tile completes the shape of the hand. Without a yaku this still counts as a missed win. */
export function completesHand(state: MatchState, seat: Seat, { tile, source }: ClaimedTile): boolean {
  const { concealed, melds } = state.seats[seat]!;
  // Only Thirteen Orphans may rob a closed kan.
  if (source === 'ankan') return melds.length === 0 && isThirteenOrphans(countKinds([...concealed, tile]));
  return waitsFor(concealed, melds, kindOf(tile));
}

/** A discarded Aka Chun is a Chun, never a five, because `kindOf` gives a tile's own face. */
function isFuriten({ concealed, melds, discards, missedWin }: SeatHand): boolean {
  if (missedWin) return true;
  const own = new Set(discards.map((discard) => kindOf(discard.tile)));
  return waits(concealed, melds).some((wait) => own.has(wait));
}

/** Every distinct way to call the tile, with exact copies. Ordinary copies of a kind count as the same. */
function calls(state: MatchState, seat: Seat, from: Seat, tile: TileId): Action[] {
  const { concealed } = state.seats[seat]!;
  const kind = kindOf(tile);
  const same = concealed.filter((t) => kindOf(t) === kind);
  const options: Action[] = [];
  const add = (type: 'chi' | 'pon', tiles: TileId[]) => {
    const banned = swapKinds(type, kind, tiles);
    // A call must leave something that may be discarded.
    if (without(concealed, tiles).some((t) => !banned.includes(kindOf(t)))) options.push({ type, tiles });
  };

  if ((seat - from + 4) % 4 === 1 && kind < EAST) {
    for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]] as const) {
      const rank = kind % 9;
      if (rank + a < 0 || rank + b > 8) continue;
      const pick = (k: Kind) => variants(concealed.filter((t) => kindOf(t) === k));
      for (const first of pick(kind + a)) for (const second of pick(kind + b)) add('chi', [first, second]);
    }
  }
  const pairs: TileId[][] = [];
  for (const [i, first] of same.entries()) {
    for (const second of same.slice(i + 1)) {
      if (!pairs.some(([a, b]) => sameVariant(a!, first) && sameVariant(b!, second))) pairs.push([first, second]);
    }
  }
  for (const pair of pairs) add('pon', pair);
  if (same.length === 3 && canAddKan(state)) options.push({ type: 'kan', tiles: same });
  return options;
}

function variants(tiles: readonly TileId[]): TileId[] {
  return tiles.filter((tile, i) => !tiles.slice(0, i).some((earlier) => sameVariant(earlier, tile)));
}

/** Swap calling: after a call, the called kind may not be discarded, nor the kind at the other end of a sequence. */
export function swapKinds(type: 'chi' | 'pon', called: Kind, own: readonly TileId[]): Kind[] {
  if (type === 'pon') return [called];
  const kinds = own.map(kindOf);
  const other = kinds.every((k) => k > called) ? called + 3 : kinds.every((k) => k < called) ? called - 3 : null;
  const sameSuit = other !== null && other >= 0 && Math.floor(other / 9) === Math.floor(called / 9);
  return sameSuit ? [called, other] : [called];
}

export function without(tiles: readonly TileId[], removed: readonly TileId[]): TileId[] {
  return tiles.filter((tile) => !removed.includes(tile));
}

// --- Maneman ---

/** The player whose first row, or first two rows, of discards this player's latest discard has just finished copying. */
export function copiedPlayer(state: MatchState, seat: Seat): { from: Seat; limit: 'mangan' | 'yakuman' } | null {
  const own = state.seats[seat]!.discards;
  const row = RULES.manemanRows.find(({ discards }) => discards === own.length);
  if (!row) return null;
  // If two players made the same discards, the one who plays before the copier is meant first.
  for (const back of [3, 2, 1]) {
    const from = ((seat + back) % 4) as Seat;
    const theirs = state.seats[from]!.discards;
    if (theirs.length < own.length) continue;
    if (own.every((discard, i) => kindOf(discard.tile) === kindOf(theirs[i]!.tile))) return { from, limit: row.limit };
  }
  return null;
}

// --- Winning ---

function winContext(
  state: MatchState,
  seat: Seat,
  win: Pick<WinContext, 'winningTile' | 'method' | 'from' | 'rinshan' | 'chankan' | 'lastTile' | 'firstTurn'>,
): WinContext {
  const { concealed, melds, riichi, ippatsu } = state.seats[seat]!;
  return {
    ...win,
    seat,
    dealer: state.dealer,
    seatWind: seatWind(state, seat),
    roundWinds: RULES.roundWinds[state.round]!,
    concealed,
    melds,
    riichi: riichi && { open: riichi.open, double: riichi.double, ippatsu },
    discarderInRiichi: win.from !== null && !!state.seats[win.from]!.riichi?.established,
    doraIndicators: doraIndicators(state.wall, state.kans),
    uraIndicators: riichi ? uraIndicators(state.wall, state.kans) : [],
  };
}

export function scoreTsumo(state: MatchState, seat: Seat, draw: 'wall' | 'rinshan' | null): WinResult | null {
  const { drawn } = state.seats[seat]!;
  if (!drawn) return null;
  return scoreWin(
    winContext(state, seat, {
      winningTile: drawn,
      method: 'tsumo',
      from: null,
      rinshan: draw === 'rinshan',
      chankan: false,
      lastTile: draw === 'wall' && remaining(state) === 0,
      firstTurn: isFirstTurn(state, seat),
    }),
  );
}

export function scoreRon(state: MatchState, seat: Seat, { from, tile, source }: ClaimedTile): WinResult | null {
  return scoreWin(
    winContext(state, seat, {
      winningTile: tile,
      method: 'ron',
      from,
      rinshan: false,
      chankan: source !== 'discard',
      lastTile: source === 'discard' && remaining(state) === 0,
      firstTurn: false,
    }),
  );
}

// --- Without a choice ---

/**
 * After a riichi the drawn tile has to go, unless it wins or makes a closed kan. Then there is nothing to ask, and the
 * server discards it. Null if the seat has a choice, or is not asked at all.
 */
export function forcedDiscard({ step, seats }: MatchState, seat: Seat): Action | null {
  if (step.type !== 'turn' || step.seat !== seat || !seats[seat]!.riichi) return null;
  const options = step.options[seat]!;
  return options.length === 1 ? options[0]! : null;
}

// --- Timeouts ---

/**
 * What happens when a seat runs out of time: pass, discard the drawn tile, or discard after a call. After a call it is
 * the last legal ordinary tile in hand order, or the last legal special tile if there is no ordinary one.
 */
export function timeoutAction(state: MatchState, seat: Seat): Action | null {
  const options = state.step.options[seat]!;
  const optional = options.find((action) => action.type === 'pass' || action.type === 'continue');
  if (optional) return optional;
  const { drawn } = state.seats[seat]!;
  const discards = options.filter((action) => action.type === 'discard');
  const isOrdinary = (tile: TileId) => 'abcd'.includes(tile[2]!);
  return (
    discards.find(({ tile }) => tile === drawn) ??
    discards.findLast(({ tile }) => isOrdinary(tile)) ??
    discards.at(-1) ??
    null
  );
}

/** Seats that are asked for something and have not answered. */
export const pendingSeats = ({ step }: MatchState): Seat[] => SEATS.filter((seat) => isPending(step, seat));

export function isPending(step: Step, seat: Seat): boolean {
  return step.options[seat]!.length > 0 && !(step.type === 'claim' && step.replies[seat]);
}

