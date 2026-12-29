/** Records seeded matches, plays them again from their files, and compares both with what the server had. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import type { MatchOptions } from '../../src/engine/match';
import type { MatchState } from '../../src/engine/types';
import { matchLog } from '../../src/server/match-log';
import { exportMatch, parseMatch, replay, type DecisionExport, type HandExport } from '../../src/server/match-report';
import { SEATS } from '../../src/shared/seats';
import { checkText, knownTiles, tilesIn } from './leaks';
import type { Style } from './players';
import { NAMES, ROOM_ID, recordMatch } from './record';

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

export function recordAndReplay(choose: Style, seeds: { from: number; matches: number }, options: Omit<MatchOptions, 'seed'> = {}): void {
  const folder = mkdtempSync(join(tmpdir(), 'akakin-replay-'));
  try {
    for (let seed = seeds.from; seed < seeds.from + seeds.matches; seed++) {
      const { ends } = recordMatch({ match: { ...options, seed: `secret-${seed}` }, seed, choose }, { recordMatch: matchLog(folder) });
      const [file, ...others] = readdirSync(folder);
      expect(others).toEqual([]);
      const text = readFileSync(join(folder, file!), 'utf8');
      rmSync(join(folder, file!));
      expect(text).not.toContain('secret');

      const record = parseMatch(text);
      expect(record.hands.map((hand) => hand.wall)).toEqual(ends.map((state) => state.wall));
      const again: MatchState[] = [];
      replay(record, { played: (_before, _played, after) => void (after.result && again.push(after)) });
      expect(again).toHaveLength(ends.length);
      ends.forEach((live, i) => {
        const { result, points, chips } = again[i]!;
        expect({ result, points, chips }).toEqual({ result: live.result, points: live.points, chips: live.chips });
        expect(record.hands[i]!.result).toEqual(plain(live.result));
      });
      expect(record.final!.standings.map((line) => line.points)).toEqual([...ends.at(-1)!.points].sort((a, b) => b - a));
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** Every line of an export holds only what its seat, or everybody, could know then. */
export function checkExport(text: string): { decisions: DecisionExport[]; hands: HandExport[] } {
  const record = parseMatch(text);
  const truths: MatchState[] = [];
  const ends: MatchState[] = [];
  replay(record, {
    played(before, { by }, after) {
      // The seed of a replay is empty, and every text contains that.
      if (by === 'player' || by === 'clock') truths.push({ ...before, seed: 'the seed' });
      if (after.result) ends.push(after);
    },
  });
  const lines = exportMatch(record);
  const whole = JSON.stringify(lines);
  for (const word of [...NAMES, ROOM_ID, record.header.time.slice(0, 10), 'time', 'names', 'room"', '"ms"', 'seed', '"wall":']) expect(whole).not.toContain(word);

  const hands = lines.filter((line) => line.type === 'hand');
  const decisions = lines.filter((line) => line.type === 'decision');
  const finished = truths.filter((state) => state.deal < hands.length);
  expect(decisions).toHaveLength(finished.length);
  decisions.forEach((line, i) => {
    const state = finished[i]!;
    checkText(JSON.stringify(line), state, line.seat);
    expect(line.view.you).toBe(line.seat);
    expect(line.view.decision!.actions[line.choice]).toBeDefined();
    const events = hands[line.hand - 1]!.events.slice(0, line.events);
    for (const seat of SEATS) {
      const known = knownTiles(state, seat);
      for (const tile of tilesIn(JSON.stringify(events))) if (!known.has(tile as never)) throw new Error(`The events show ${tile} too early.`);
    }
  });
  hands.forEach((hand, i) => {
    // The result is what all four windows show.
    for (const seat of SEATS) checkText(JSON.stringify(hand), { ...ends[i]!, seed: 'the seed' }, seat);
  });
  return { decisions, hands };
}
