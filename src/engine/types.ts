/** The match state. It holds every secret (wall, seed, hands, furiten), so only `view.ts` may turn it into messages. */
import type { Seat } from '../shared/seats';
import type { Meld, WinResult } from './scoring/types';
import type { Kind, TileId } from './tiles';

export type Action =
  | { type: 'discard'; tile: TileId }
  /** Declares and discards in one step, so there is nothing to undo on the server. */
  | { type: 'riichi'; tile: TileId; open: boolean }
  | { type: 'tsumo' }
  | { type: 'ankan'; tiles: TileId[] }
  | { type: 'kakan'; tile: TileId }
  /** Kyuushu kyuuhai: abort the hand on the first draw. */
  | { type: 'nine-terminals' }
  | { type: 'ron' }
  /** Claim Maneman with the discard just made. */
  | { type: 'maneman' }
  /** For calls, `tiles` are the exact copies taken from the caller's hand. `kan` calls a discard. */
  | { type: 'chi' | 'pon' | 'kan'; tiles: TileId[] }
  | { type: 'pass' }
  /** Leave the result screen. */
  | { type: 'continue' };

export interface Discard {
  tile: TileId;
  /** The tile was discarded as it was drawn. */
  drawn: boolean;
  /** Riichi was declared with this discard. */
  riichi: boolean;
  /** Who called the tile. It stays in this list, because furiten, Maneman and Nagashi Mangan need it. */
  calledBy: Seat | null;
}

export interface Riichi {
  open: boolean;
  double: boolean;
  /** Set once nobody won on the declaring discard. */
  established: boolean;
  /** Set when a riichi bet was paid. Open Riichi has none. */
  paid: boolean;
  /** Every kind that completes the hand. No view has it. */
  waits: Kind[];
  /** The tiles of an Open Riichi that everybody sees, in hand order. Null for a riichi. */
  shown: TileId[] | null;
}

export interface SeatHand {
  /** Without the drawn tile. */
  concealed: TileId[];
  drawn: TileId | null;
  melds: Meld[];
  discards: Discard[];
  riichi: Riichi | null;
  ippatsu: boolean;
  /** Missed a winning tile since the last draw or call, or at any time after riichi. */
  missedWin: boolean;
}

/** What the match is waiting for. `options[seat]` is empty for seats that have nothing to decide. */
export type Step = { options: Action[][] } & (
  | { type: 'turn'; seat: Seat; draw: 'wall' | 'rinshan' | null }
  | { type: 'claim'; from: Seat; tile: TileId; source: 'discard' | 'kakan' | 'ankan'; replies: (Action | null)[] }
  | { type: 'result' }
  | { type: 'over' }
);

/** Public by construction: everything here is shown to all four players when the hand ends. */
export interface HandResult {
  reason: 'win' | 'maneman' | 'nagashi-mangan' | 'exhaustive' | 'four-winds' | 'nine-terminals';
  wins: {
    seat: Seat;
    from: Seat | null;
    concealed: TileId[];
    melds: Meld[];
    winningTile: TileId;
    result: WinResult;
    uraIndicators: TileId[];
  }[];
  /** For Maneman: who copied whom. For Nagashi Mangan: who achieved it (`from` is null). */
  special: { seat: Seat; from: Seat | null; limit: 'mangan' | 'yakuman' }[];
  /** The hands that are shown: tenpai hands at an exhaustive draw, or the hand of the player who aborted. */
  shown: { seat: Seat; tiles: TileId[] }[];
  honba: number;
  /** Riichi bets on the table when the hand ended, before anybody took them. */
  bets: number;
  /** The change by this settlement. Riichi bets that were paid earlier in the hand are not part of it. */
  pointDeltas: number[];
  /** What `pointDeltas` is made of: the hands or the noten payment, the honba, and the riichi bets taken by winners. */
  pointLines: { id: 'hand' | 'noten' | 'honba' | 'riichi'; deltas: number[] }[];
  /** All chips of the hand, including those paid at once for the Golden Pei. */
  chips: { id: string; deltas: number[] }[];
  chipDeltas: number[];
  points: number[];
  chipTotals: number[];
  /** The match ends after this hand. */
  last: boolean;
}

export interface FinalResult {
  /** In final order. Tied players share a place. */
  standings: {
    seat: Seat;
    place: number;
    points: number;
    /** The points above the return, then the place bonus (uma, oka and leftover riichi bets), then the chips. */
    overReturn: number;
    placeBonus: number;
    chips: number;
    chipPoints: number;
    total: number;
  }[];
}

/** What just happened in public, for calls and animations. `no` rises with every new list. */
export interface PublicEvents {
  no: number;
  list: PublicEvent[];
}
export type PublicEvent =
  | { type: 'deal' }
  | { type: 'draw'; seat: Seat }
  | { type: 'discard'; seat: Seat; tile: TileId }
  | { type: 'riichi'; seat: Seat; open: boolean }
  | { type: 'chi' | 'pon' | 'ankan' | 'kakan' | 'daiminkan'; seat: Seat }
  | { type: 'dora'; indicator: TileId }
  | { type: 'end'; reason: HandResult['reason'] }
  | { type: 'final' };

export interface MatchState {
  seed: string;
  /** Special tiles that this match replaces by ordinary ones. Empty in every game that people play. */
  plain: readonly TileId[];
  /** An extra round follows if nobody has `RULES.returnPoints` after the last one. */
  extraRound: boolean;
  /** Counts the deals of this match, from 0. */
  deal: number;
  /** Index into `RULES.roundWinds`. */
  round: number;
  dealer: Seat;
  honba: number;
  bets: number;
  points: number[];
  chips: number[];

  wall: TileId[];
  /** The place of the next tile of the live wall. */
  drawIndex: number;
  kans: number;
  /** A call or kan ended the first uninterrupted go-around. */
  interrupted: boolean;
  seats: SeatHand[];
  /** Chips paid during the hand, before its result. */
  handChips: HandResult['chips'];

  step: Step;
  /** Per seat, how many decisions it was asked for. A seat learns only its own number. */
  decisions: number[];
  events: PublicEvents;
  result: HandResult | null;
  next: { round: number; dealer: Seat; honba: number } | null;
  final: FinalResult | null;
}
