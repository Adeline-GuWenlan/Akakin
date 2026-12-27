/**
 * The shuffle log: one line of JSON for each deal, with its id and the whole order of the tiles.
 *
 * A line is written when its hand is over, or when the server stops. The file lies on a computer that is used for playing,
 * so an order must not be in it while somebody could still profit from it. The seed is never written, because it would also
 * give away the later deals of the match.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shuffleId } from '../engine/wall';
import type { TileId } from '../engine/tiles';
import type { MatchState } from '../engine/types';

export interface DealRecord {
  /** The same id that the players saw. */
  id: string;
  /** When the tiles were dealt. */
  time: string;
  room: string;
  /** Counts the matches of the room, from 1. */
  match: number;
  /** Counts the deals of the match, from 1. */
  deal: number;
  /** As in `MatchState`. */
  round: number;
  dealer: number;
  honba: number;
  /** All 136 places in order, with the exact copies. `src/engine/wall.ts` says what each place is for. */
  tiles: TileId[];
}

export type RecordDeal = (record: DealRecord) => void;

export const recordOf = (state: MatchState, dealtAt: number, room: string, match: number): DealRecord => ({
  id: shuffleId(state.wall),
  time: new Date(dealtAt).toISOString(),
  room,
  match,
  deal: state.deal + 1,
  round: state.round,
  dealer: state.dealer,
  honba: state.honba,
  tiles: [...state.wall],
});

/** The log lies in the project's `logs` folder. `program` is the address of a file that was built to dist/server/. */
export const logPath = (program: string): string =>
  process.env.SHUFFLE_LOG || fileURLToPath(new URL('../../logs/shuffles.jsonl', program));

/** Appends to a file. The game goes on if that fails; the first failure is reported. */
export function shuffleLog(path: string): RecordDeal {
  let failed = false;
  return (record) => {
    try {
      mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, `${JSON.stringify(record)}\n`);
    } catch (error) {
      if (!failed) console.error(`The shuffle log cannot be written: ${(error as Error).message}`);
      failed = true;
    }
  };
}
