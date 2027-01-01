/** What one seat may see. Built field by field: nothing is copied from the state as a whole and then trimmed. */
import { SEATS, type Seat } from '../shared/seats';
import { forcedDiscard, furitenWaits, isPending, remaining, seatWind } from './legal';
import { RULES } from './scoring/config';
import type { Meld } from './scoring/types';
import type { Kind, TileId } from './tiles';
import type { Action, Discard, FinalResult, HandResult, MatchState, PublicEvents } from './types';
import { doraIndicators, shuffleId } from './wall';

export interface SeatView {
  you: Seat;
  /** Names the order of the tiles without telling anything about it. The server's shuffle log has the order under it. */
  shuffleId: string;
  /** 0 is the East-West round, 1 the South-North round. */
  round: number;
  roundWinds: readonly Kind[];
  /** The hand within the round is the dealer's starting seat. */
  dealer: Seat;
  honba: number;
  bets: number;
  remaining: number;
  doraIndicators: TileId[];
  /** Whose turn it is. Null between a discard and the next turn, and after the hand. It never shows who may call. */
  active: Seat | null;
  players: PlayerView[];
  /** Your own tiles, in hand order, without the drawn one. */
  hand: TileId[];
  drawn: TileId | null;
  /**
   * The kinds you wait for while you are furiten, otherwise null. Nobody else learns of it. A missed win counts only once the
   * claim is closed, so this never tells that somebody else may still call the tile.
   */
  furiten: Kind[] | null;
  /**
   * What you are asked for, or null. The number is your own count of decisions, and an answer must repeat it. You are not
   * asked for the only possible discard after a riichi: the server makes it.
   */
  decision: { id: number; actions: Action[] } | null;
  events: PublicEvents;
  result: HandResult | null;
  final: FinalResult | null;
}

export interface PlayerView {
  seat: Seat;
  wind: Kind;
  points: number;
  chips: number;
  concealedCount: number;
  hasDrawn: boolean;
  melds: Meld[];
  discards: Discard[];
  riichi: 'riichi' | 'open' | null;
  /** The bet of 1,000 points for this hand's riichi lies on the table. Open Riichi has none. */
  stick: boolean;
  /**
   * The concealed tiles that an Open Riichi shows, in hand order. Null for everyone else. Nothing says where they stand in the
   * hand, and nobody is told the wait.
   */
  shown: TileId[] | null;
}

export function viewFor(state: MatchState, you: Seat): SeatView {
  const own = state.seats[you]!;
  const { step } = state;
  return {
    you,
    shuffleId: shuffleId(state.wall),
    round: state.round,
    roundWinds: RULES.roundWinds[state.round]!,
    dealer: state.dealer,
    honba: state.honba,
    bets: state.bets,
    remaining: remaining(state),
    doraIndicators: doraIndicators(state.wall, state.kans),
    active: step.type === 'turn' ? step.seat : null,
    players: SEATS.map((seat): PlayerView => {
      const hand = state.seats[seat]!;
      return {
        seat,
        wind: seatWind(state, seat),
        points: state.points[seat]!,
        chips: state.chips[seat]!,
        concealedCount: hand.concealed.length,
        hasDrawn: hand.drawn !== null,
        melds: hand.melds.map(({ type, tiles, called, from }) => ({ type, tiles, called, from })),
        discards: hand.discards.map(({ tile, drawn, riichi, calledBy }) => ({ tile, drawn, riichi, calledBy })),
        riichi: hand.riichi ? (hand.riichi.open ? 'open' : 'riichi') : null,
        stick: hand.riichi?.paid ?? false,
        shown: hand.riichi?.shown ?? null,
      };
    }),
    hand: own.concealed,
    drawn: own.drawn,
    furiten: state.result ? null : furitenWaits(own),
    decision: isPending(step, you) && !forcedDiscard(state, you) ? { id: state.decisions[you]!, actions: step.options[you]! } : null,
    events: state.events,
    result: state.result,
    final: state.final,
  };
}
