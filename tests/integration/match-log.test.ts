/** Two matches through real sockets, and the files that the server wrote about them. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { forcedDiscard, pendingSeats, timeoutAction } from '../../src/engine/legal';
import { applyAction, claimManeman, createMatch, type MatchOptions } from '../../src/engine/match';
import type { Action, MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { matchLog, type Maker } from '../../src/server/match-log';
import { parseMatch, replay } from '../../src/server/match-report';
import { RIICHI_DISCARD_MS } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { COPIED, JUNK, rig } from '../support/deal';
import { seededRandom, sensible } from '../support/players';
import { FakeTime } from '../support/time';
import { checkExport } from '../support/replays';
import { Server, type Window } from './harness';

/** Its match has a riichi with discards by the server, and several hands. A change in scoring may need another. */
const SEED = 'recorded-5';

const folder = mkdtempSync(join(tmpdir(), 'akakin-matches-'));
const time = new FakeTime();
/** In the first hand of the rematch, West copies East if everybody discards what they draw. */
const REMATCH: MatchOptions = { seed: 'recorded-rematch', firstWall: rig({ ...COPIED, hands: [...JUNK] }) };
const matches = [{ seed: SEED }, REMATCH];
let server: Server;
beforeAll(async () => void (server = await Server.start({ time, newMatch: () => matches.shift()!, recordMatch: matchLog(folder) })));
afterAll(() => rmSync(folder, { recursive: true }));

const file = (match: number) => readFileSync(join(folder, readdirSync(folder).find((name) => name.endsWith(`-${match}.jsonl`))!), 'utf8');

/** Follows a match in a copy of the engine, and notes what the file must say about it. */
class Followed {
  readonly actions: { seat: Seat; by: Maker; action: Action }[][] = [[]];
  readonly ends: MatchState[] = [];

  constructor(
    readonly windows: Window[],
    private readonly match: number,
    public truth: MatchState,
  ) {}

  async step(seat: Seat, action: Action, by: Maker): Promise<void> {
    const before = this.truth;
    if (by === 'player') this.windows[seat]!.act({ type: 'play', decision: before.decisions[seat]!, action });
    const next = applyAction(before, seat, action);
    this.truth = claimManeman(next);
    if (!before.result) this.actions.at(-1)!.push({ seat, by, action });
    if (this.truth !== next) this.actions.at(-1)!.push({ seat, by: 'maneman', action: { type: 'maneman' } });
    if (this.truth.deal > before.deal) this.actions.push([]);
    if (!before.result && this.truth.result) this.ends.push(this.truth);
    await this.settled();
    // The match, then only hands that are over, and at last the standings.
    const over = this.ends.at(-1)?.result!.last ? 1 : 0;
    expect(file(this.match).trimEnd().split('\n')).toHaveLength(1 + this.ends.length + over);
  }

  async settled(): Promise<void> {
    for (const seat of SEATS) {
      const window = this.windows[seat]!;
      const view: unknown = JSON.parse(JSON.stringify(viewFor(this.truth, seat)));
      await window.until(() => {
        if (!window.room?.table) return false;
        const { clock: _, ...table } = window.room.table;
        return isDeepStrictEqual(table, view);
      }, 'the news');
    }
  }

  /** One action of a random player, or of the server after a riichi. */
  async next(random: () => number): Promise<void> {
    const seats = pendingSeats(this.truth);
    const seat = seats[Math.floor(random() * seats.length)]!;
    const forced = forcedDiscard(this.truth, seat);
    if (forced) {
      time.advance(RIICHI_DISCARD_MS);
      return this.step(seat, forced, 'riichi');
    }
    time.advance(200);
    return this.step(seat, sensible(this.windows[seat]!.room!.table!, random), 'player');
  }

  check(): void {
    const record = parseMatch(file(this.match));
    expect(record.header.names).toEqual(['P0', 'P1', 'P2', 'P3']);
    expect(record.hands.map((hand) => hand.actions.map(({ seat, by, action }) => ({ seat, by, action })))).toEqual(this.actions);
    expect(record.hands.map((hand) => hand.result).filter(Boolean)).toEqual(JSON.parse(JSON.stringify(this.ends.map((state) => state.result))));
    replay(record);
    checkExport(file(this.match));
  }
}

async function start(windows: Window[], match: number, options: MatchOptions): Promise<Followed> {
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  for (const w of windows) await w.until(() => w.room!.phase === 'table', 'the table');
  const followed = new Followed(windows, match, createMatch(options));
  await followed.settled();
  return followed;
}

test('a timeout, a riichi, a reconnect, a rematch, a Maneman and a stopped server give correct files', { timeout: 60_000 }, async () => {
  const windows = await server.fourSeated();
  expect(windows[1]!.room!.recorded).toBe(true);
  const first = await start(windows, 1, { seed: SEED });
  const random = seededRandom(5);

  // East does nothing at first.
  const late = timeoutAction(first.truth, 0)!;
  time.advance(25_000);
  await first.step(0, late, 'clock');
  for (let steps = 0; first.truth.step.type !== 'over'; steps++) {
    if (steps === 20) {
      const lost = windows[2]!;
      await lost.close();
      windows[2] = await server.resume(lost);
      await first.settled();
    }
    await first.next(random);
  }
  const makers = first.actions.flat().map(({ by }) => by);
  expect(new Set(makers)).toEqual(new Set(['clock', 'riichi', 'player']));
  expect(first.ends.length).toBeGreaterThan(2);
  first.check();
  const { hands, final } = parseMatch(file(1));
  expect(hands[0]!.actions[0]).toMatchObject({ seat: 0, by: 'clock', ms: 25_000 });
  expect(final!.standings).toEqual(first.truth.final!.standings);
  const finished = file(1);

  const second = await start(windows, 2, REMATCH);
  while (!second.truth.result) {
    const seat = pendingSeats(second.truth)[0]!;
    const { drawn } = windows[seat]!.room!.table!;
    await second.step(seat, drawn ? { type: 'discard', tile: drawn } : { type: 'pass' }, 'player');
  }
  expect(second.truth.result.reason).toBe('maneman');
  expect(second.actions[0]!.at(-1)).toEqual({ seat: 2, by: 'maneman', action: { type: 'maneman' } });
  while (second.truth.deal < 1 || second.actions.at(-1)!.length < 9) await second.next(random);
  await server.stop();
  second.check();
  const stopped = parseMatch(file(2));
  expect(stopped.hands.map((hand) => hand.result === null)).toEqual([false, true]);
  expect(stopped.final).toBeNull();
  expect(file(1)).toBe(finished);
  expect(readdirSync(folder)).toHaveLength(2);
});
