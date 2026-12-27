/** The contract between the engine and scoring: a complete winning context goes in, a structured result comes out. */
import type { Seat } from '../../shared/seats';
import type { Kind, TileId } from '../tiles';

export type MeldType = 'chi' | 'pon' | 'ankan' | 'daiminkan' | 'kakan';

export interface Meld {
  type: MeldType;
  /** All tiles of the meld, including the called one. A kakan's added tile comes last. */
  tiles: TileId[];
  /** The tile taken from another player, and who discarded it. Both are null for an ankan. */
  called: TileId | null;
  from: Seat | null;
}

export interface WinContext {
  seat: Seat;
  dealer: Seat;
  seatWind: Kind;
  roundWinds: readonly Kind[];
  /** The concealed tiles without the winning tile. */
  concealed: readonly TileId[];
  /** In the order in which they were made. */
  melds: readonly Meld[];
  winningTile: TileId;
  method: 'tsumo' | 'ron';
  /** Who discarded the winning tile, or whose kan was robbed. Null for a Tsumo. */
  from: Seat | null;
  riichi: { open: boolean; double: boolean; ippatsu: boolean } | null;
  /** Whether `from` has an established riichi. A riichi declared with the winning discard itself is not established. */
  discarderInRiichi: boolean;
  /** The winning tile is the replacement tile after a kan. */
  rinshan: boolean;
  /** The winning tile was taken from another player's kan. */
  chankan: boolean;
  /** A Tsumo with the last tile of the live wall, or a Ron on the last discard. */
  lastTile: boolean;
  /** A Tsumo with the player's first draw, before any call. */
  firstTurn: boolean;
  doraIndicators: readonly TileId[];
  /** Empty unless the winner is in riichi. */
  uraIndicators: readonly TileId[];
}

export type Limit = 'mangan' | 'haneman' | 'baiman' | 'sanbaiman' | 'yonbaiman' | 'yakuman';

export interface YakuLine {
  id: string;
  /** 0 for a yakuman. */
  han: number;
  /** 1 for a yakuman, 0 otherwise. */
  yakuman: number;
}

export interface WinResult {
  /**
   * The chosen face of every tile that could have been read in more than one way, even if it stands for itself. `winAs`
   * is the face of the winning tile.
   */
  wilds: { tile: TileId; as: Kind }[];
  winAs: Kind;
  yaku: YakuLine[];
  /** Empty for a yakuman, where dora change nothing. */
  dora: { id: string; han: number }[];
  /** 0 for a yakuman. */
  han: number;
  /** 0 for a yakuman. */
  fu: number;
  limit: Limit | null;
  /** How many yakuman are paid. */
  yakuman: number;
  /** Who has to pay for a yakuman after feeding its last set, although this player may not have dealt in. */
  liable: Seat | null;
  basePoints: number;
  /** Per seat, adding up to zero. Honba and riichi bets are not included: the engine adds them. */
  pointDeltas: number[];
  /** Each reason with its chips per seat. Every line adds up to zero. */
  chips: { id: string; deltas: number[] }[];
}
