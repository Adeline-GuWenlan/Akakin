/** Reads the match log: plays each match again, compares every result, and makes the training data. See `docs/MATCH_LOG.md`. */
import { isDeepStrictEqual } from 'node:util';
import { IllegalAction, applyAction, claimManeman, createMatch, finalResult } from '../engine/match';
import { forcedDiscard, sameAction, timeoutAction } from '../engine/legal';
import { TILES, isSpecial, kindName, kindOf, sortTiles, type Kind, type TileId } from '../engine/tiles';
import { RULES_VERSION } from '../engine/scoring/config';
import type { Action, FinalResult, HandResult, MatchState } from '../engine/types';
import { viewFor, type SeatView } from '../engine/view';
import { SEATS, type Seat } from '../shared/seats';
import { LOG_FORMAT, currentRules, digestOf, type FinalLine, type HandLine, type HeaderLine, type LogLine, type Maker, type Played } from './match-log';

/** A file that cannot be read, or whose match ends in another way when it is played again. */
export class Mismatch extends Error {}

export interface MatchRecord {
  header: HeaderLine;
  hands: HandLine[];
  /** Null: the match was not finished, or it is still being played. */
  final: FinalLine | null;
}

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** Reads a file and checks its digests. It does not look at the game. */
export function parseMatch(text: string): MatchRecord {
  let before = '';
  const lines = text.trimEnd().split('\n').map((line, i) => {
    const damaged = new Mismatch(`line ${i + 1} was changed or is damaged`);
    let content: LogLine;
    let digest: string;
    try {
      ({ digest, ...content } = JSON.parse(line) as LogLine & { digest: string });
    } catch {
      throw damaged;
    }
    before = digestOf(content, before);
    if (digest !== before) throw damaged;
    return content;
  });
  const [header, ...rest] = lines;
  if (header?.type !== 'match') throw new Mismatch('the first line does not describe a match');
  if (header.format !== LOG_FORMAT) throw new Mismatch(`the format ${header.format} is unknown, this program reads ${LOG_FORMAT}`);
  const last = rest.at(-1);
  const final = last?.type === 'final' ? last : null;
  const hands = (final ? rest.slice(0, -1) : rest).map((line) => {
    if (line.type !== 'hand') throw new Mismatch(`a line of the type "${line.type}" is in the wrong place`);
    return line;
  });
  return { header, hands, final };
}

export interface Watcher {
  /** A hand was dealt. */
  dealt?(state: MatchState, hand: HandLine): void;
  /** `played` leads from one state to the other. */
  played?(before: MatchState, played: Played, after: MatchState): void;
}

/** Plays a match again from its walls and actions. Throws a `Mismatch` at the first thing that is not as it was recorded. */
export function replay({ header, hands, final }: MatchRecord, watcher: Watcher = {}): void {
  if (header.rulesVersion !== RULES_VERSION || !isDeepStrictEqual(header.rules, plain(currentRules()))) {
    throw new Mismatch(`it was played with other rules (version ${header.rulesVersion})`);
  }
  let state: MatchState | null = null;
  for (const [i, hand] of hands.entries()) {
    const fail = (why: string): never => {
      throw new Mismatch(`hand ${i + 1}: ${why}`);
    };
    if (!isWall(hand.wall)) fail('the wall is not a set of 136 tiles');
    if (!state) state = createMatch({ seed: '', firstWall: hand.wall, extraRound: header.extraRound });
    else {
      if (!state.result || state.result.last) fail('the match was over before it');
      for (const seat of SEATS) state = applyAction(state!, seat, { type: 'continue' }, hand.wall);
    }
    const { deal, round, dealer, honba, bets }: MatchState = state!;
    if (!isDeepStrictEqual([deal + 1, round, dealer, honba, bets], [hand.deal, hand.round, hand.dealer, hand.honba, hand.bets])) {
      fail('the round, dealer, honba or sticks are different');
    }
    watcher.dealt?.(state!, hand);
    for (const [n, played] of hand.actions.entries()) {
      const before: MatchState = state!;
      if (before.result) fail(`action ${n + 1} comes after the end`);
      const { seat, by, action } = played;
      const server = claimManeman(before) !== before ? 'maneman' : forcedDiscard(before, seat) ? 'riichi' : null;
      try {
        state = applyAction(before, seat, action);
      } catch (error) {
        if (!(error instanceof IllegalAction)) throw error;
        fail(`action ${n + 1} is not possible`);
      }
      if (server ? by !== server : by === 'riichi' || by === 'maneman') fail(`action ${n + 1} was not made by "${by}"`);
      if (by === 'maneman' && action.type !== 'maneman') fail(`action ${n + 1} is not a Maneman`);
      if (by === 'clock' && !sameAction(action, timeoutAction(before, seat)!)) fail(`action ${n + 1} is not what the clock plays`);
      watcher.played?.(before, played, state!);
    }
    if (!hand.result) {
      if (state!.result) fail('it was finished, but its result is missing');
      if (i !== hands.length - 1) fail('it is not finished, but others follow');
    } else if (!isDeepStrictEqual(plain(state!.result), hand.result)) fail('the result is different');
  }
  const over = !!state?.result?.last;
  if (over !== (final !== null)) throw new Mismatch(over ? 'the final standings are missing' : 'the final standings come too early');
  if (final && !isDeepStrictEqual(plain(finalResult(state!).standings), final.standings)) throw new Mismatch('the final standings are different');
}

/** 136 different tiles, four of each kind. A training deck has other copies than the game. */
function isWall(wall: readonly TileId[]): boolean {
  const kinds = new Map<Kind, number>();
  for (const tile of wall) if (tile.startsWith(kindName(kindOf(tile)))) kinds.set(kindOf(tile), (kinds.get(kindOf(tile)) ?? 0) + 1);
  return wall.length === TILES.length && new Set(wall).size === TILES.length && [...kinds.values()].every((n) => n === 4);
}

// --- The list ---

export function summary({ header, hands, final }: MatchRecord): string {
  const { time, room, match, names } = header;
  const points = (total: number) => `${total > 0 ? '+' : ''}${total}`;
  const end = final
    ? final.standings.map(({ seat, place, total }) => `${place}. ${names[seat]} ${points(total)}`).join(', ')
    : `${names.join(', ')}: not finished`;
  return `${time.slice(0, 16).replace('T', ' ')} UTC  room ${room}  match ${match}  ${hands.length} hands  ${end}`;
}

// --- Training data ---

const EXPORT_FORMAT = 2;

/** What everybody could see and hear, one after the other. */
export type HandEvent =
  | { type: 'deal'; indicator: TileId }
  /** `rinshan`: the replacement tile after a kan. */
  | { type: 'draw'; seat: Seat; rinshan: boolean }
  /** Followed by the discard. `shown`: the concealed tiles that an Open Riichi shows, otherwise null. */
  | { type: 'riichi'; seat: Seat; open: boolean; shown: TileId[] | null }
  | { type: 'discard'; seat: Seat; tile: TileId; drawn: boolean; riichi: boolean }
  /** The meld as it lies on the table afterwards. */
  | { type: 'chi' | 'pon' | 'daiminkan' | 'ankan' | 'kakan'; seat: Seat; tiles: TileId[]; called: TileId | null; from: Seat | null }
  | { type: 'dora'; indicator: TileId }
  | { type: 'end'; reason: HandResult['reason'] };

export interface MatchExport {
  type: 'match';
  format: typeof EXPORT_FORMAT;
  rulesVersion: number;
  rules: HeaderLine['rules'];
  /** Whether an extra round follows if nobody has 30,000 points at the end. */
  extraRound: boolean;
  /** Which special tiles were in the deck. */
  specialTiles: TileId[];
  /** Null for a match that was not finished. */
  standings: FinalResult['standings'] | null;
}

export interface HandExport {
  type: 'hand';
  hand: number;
  round: number;
  dealer: Seat;
  honba: number;
  bets: number;
  /** By seat, when the hand was dealt. */
  points: number[];
  chips: number[];
  events: HandEvent[];
  result: HandResult;
}

export interface DecisionExport {
  type: 'decision';
  hand: number;
  seat: Seat;
  /** How many events of the hand had happened. */
  events: number;
  /** Without what follows from the rest: the hand, the discards and the events. So old and new exports are the same. */
  view: Omit<SeatView, 'furiten'>;
  /** The index of the chosen action in `view.decision.actions`. */
  choice: number;
  by: Extract<Maker, 'player' | 'ai' | 'clock'>;
  /** What came of it. The seat could not know this. */
  outcome: { points: number; chips: number; place: number | null; total: number | null };
}

/** The lines for one match: the match, then each finished hand, followed by its decisions. */
export function exportMatch(record: MatchRecord): (MatchExport | HandExport | DecisionExport)[] {
  const { header, hands, final } = record;
  const standings = final?.standings ?? null;
  const lines: (MatchExport | HandExport | DecisionExport)[] = [
    {
      type: 'match',
      format: EXPORT_FORMAT,
      rulesVersion: header.rulesVersion,
      rules: header.rules,
      extraRound: header.extraRound,
      specialTiles: sortTiles((hands[0]?.wall ?? []).filter(isSpecial)),
      standings,
    },
  ];
  let current: HandExport | null = null;
  replay(record, {
    dealt(state, { deal, round, dealer, honba, bets, result }) {
      // What came of an unfinished hand is not known.
      current = result && { type: 'hand', hand: deal, round, dealer, honba, bets, points: state.points, chips: state.chips, events: [], result };
      if (!current) return;
      current.events.push(...eventsOf(state, null));
      lines.push(current);
    },
    played(before, { seat, by, action }, after) {
      if (!current) return;
      const { hand, events, result, points, chips } = current;
      if (by === 'player' || by === 'ai' || by === 'clock') {
        const { furiten: _, ...view } = viewFor(before, seat);
        const own = standings?.find((line) => line.seat === seat);
        lines.push({
          ...{ type: 'decision', hand, seat, events: events.length, view },
          choice: view.decision!.actions.findIndex((option) => sameAction(option, action)),
          by,
          outcome: {
            points: result.points[seat]! - points[seat]!,
            chips: result.chipTotals[seat]! - chips[seat]!,
            place: own?.place ?? null,
            total: own?.total ?? null,
          },
        });
      }
      if (after.events.no !== before.events.no) events.push(...eventsOf(after, action));
    },
  });
  return lines;
}

/** The latest events with the public details that a screen finds elsewhere in the view. */
export function eventsOf(state: MatchState, action: Action | null): HandEvent[] {
  return state.events.list.map((event): HandEvent => {
    switch (event.type) {
      case 'deal':
        return { type: 'deal', indicator: viewFor(state, 0).doraIndicators[0]! };
      case 'draw':
        return { type: 'draw', seat: event.seat, rinshan: state.step.type === 'turn' && state.step.draw === 'rinshan' };
      case 'riichi':
        return { type: 'riichi', seat: event.seat, open: event.open, shown: state.seats[event.seat]!.riichi!.shown };
      case 'discard': {
        const { drawn, riichi } = state.seats[event.seat]!.discards.at(-1)!;
        return { type: 'discard', seat: event.seat, tile: event.tile, drawn, riichi };
      }
      case 'dora':
      case 'end':
        return event;
      case 'final':
        throw new Error('A hand does not contain the end of the match.');
      default: {
        const { melds } = state.seats[event.seat]!;
        const meld = action?.type === 'kakan' ? melds.find((m) => m.tiles.includes(action.tile))! : melds.at(-1)!;
        return { type: event.type, seat: event.seat, tiles: meld.tiles, called: meld.called, from: meld.from };
      }
    }
  });
}
