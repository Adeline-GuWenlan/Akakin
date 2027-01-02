/**
 * The match log: one file for each match, with everything that is needed to play it again. `docs/MATCH_LOG.md` describes it.
 *
 * A hand is written when it is over, or when the server stops. The file lies on a computer that is used for playing, so
 * nothing of a hand may be in it while somebody could still profit from it. The seed is never written, because it would
 * also give away the later hands.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finalResult } from '../engine/match';
import { RULES, RULES_VERSION, YAKU_HAN } from '../engine/scoring/config';
import type { TileId } from '../engine/tiles';
import type { Action, FinalResult, HandResult, MatchState } from '../engine/types';
import type { TimeLimit } from '../shared/protocol';
import type { Seat } from '../shared/seats';

export const LOG_FORMAT = 2;

/**
 * Who made an action: the player, an AI, the clock when the time was up or an AI had no answer, or the server. It discards
 * after a riichi, when only one action was possible, and it claims a Maneman.
 */
export type Maker = 'player' | 'ai' | 'clock' | 'riichi' | 'maneman';

export interface Played {
  seat: Seat;
  /** Milliseconds since the seat was asked. */
  ms: number;
  by: Maker;
  action: Action;
}

/** What the table notes about a hand while it is played. */
export interface HandNotes {
  dealtAt: number;
  /** Riichi bets on the table when the hand was dealt. */
  bets: number;
  actions: Played[];
}

export interface HeaderLine {
  type: 'match';
  format: number;
  rulesVersion: number;
  rules: { RULES: typeof RULES; YAKU_HAN: typeof YAKU_HAN };
  time: string;
  room: string;
  /** Counts the matches of the room, from 1. */
  match: number;
  /** By seat. */
  names: string[];
  /** By seat: whether an AI played it. Missing in matches before 2027-01-01, which had none. */
  ai?: boolean[];
  /** As in `MatchState`. Missing in matches of version 1 of the rules, which had no extra round. */
  extraRound: boolean;
  /** In seconds. Missing in matches before 2026-12-31, which all had 5 + 20 and nothing before or after it. */
  timeLimit: TimeLimit;
}

export interface HandLine {
  type: 'hand';
  /** Counts the hands of the match, from 1. */
  deal: number;
  /** As in `MatchState`. */
  round: number;
  dealer: Seat;
  honba: number;
  bets: number;
  /** All 136 places in order. `src/engine/wall.ts` says what each place is for. */
  wall: TileId[];
  /** Without the clicks that leave the result. */
  actions: Played[];
  /** Null: the server stopped in the middle of the hand. */
  result: HandResult | null;
}

export interface FinalLine {
  type: 'final';
  standings: FinalResult['standings'];
}

export type LogLine = HeaderLine | HandLine | FinalLine;

/** Gets each hand of one match when it is over, or when the table closes before that. */
export type RecordHand = (state: MatchState, notes: HandNotes) => void;
/** Starts the record of a match. */
export type RecordMatch = (start: Pick<HeaderLine, 'room' | 'match' | 'names' | 'extraRound' | 'timeLimit'> & { startedAt: number; ai: boolean[] }) => RecordHand;

export const currentRules = (): HeaderLine['rules'] => ({ RULES, YAKU_HAN });

/** Each line ends with a digest of itself and of the one before, so that a change shows even where the result stays the same. */
export function digestOf(line: LogLine, before: string): string {
  return createHash('sha256').update(before).update(JSON.stringify(line)).digest('hex').slice(0, 16);
}

/** `MATCH_LOG=off` switches the log off. Any other value is the folder for it. */
export const isLogOff = (): boolean => process.env.MATCH_LOG === 'off';

/** The project's `logs/matches` folder. `program` is the address of a file that was built to dist/server/. */
export const matchFolder = (program: string): string =>
  (!isLogOff() && process.env.MATCH_LOG) || fileURLToPath(new URL('../../logs/matches', program));

/** Writes each match to a file of its own. The game goes on if that fails; the first failure of a match is reported. */
export function matchLog(folder: string): RecordMatch {
  return ({ startedAt, room, match, names, ai, extraRound, timeLimit }) => {
    const time = new Date(startedAt).toISOString();
    const path = join(folder, `${time.slice(0, 19).replaceAll(':', '-')}-${room}-${match}.jsonl`);
    const lines: string[] = [];
    let digest = '';
    let broken = false;
    let reported = false;
    const write = (line: LogLine) => {
      digest = digestOf(line, digest);
      lines.push(`${JSON.stringify({ ...line, digest })}\n`);
      try {
        mkdirSync(folder, { recursive: true });
        // A failed write may have left a part of a line behind, so the next one starts the file again.
        if (broken) writeFileSync(path, lines.join(''));
        else appendFileSync(path, lines.at(-1)!);
        broken = false;
      } catch (error) {
        if (!reported) console.error(`The match log cannot be written: ${(error as Error).message}`);
        broken = reported = true;
      }
    };
    write({ type: 'match', format: LOG_FORMAT, rulesVersion: RULES_VERSION, rules: currentRules(), time, room, match, names, ai, extraRound, timeLimit });
    return (state, { bets, actions }) => {
      const { deal, round, dealer, honba, wall, result } = state;
      write({ type: 'hand', deal: deal + 1, round, dealer, honba, bets, wall, actions, result });
      if (result?.last) write({ type: 'final', standings: finalResult(state).standings });
    };
  };
}
