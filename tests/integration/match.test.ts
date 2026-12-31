/** Complete matches through real sockets. A copy of the engine, fed with the same actions, says what is true. */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { forcedDiscard, pendingSeats, timeoutAction } from '../../src/engine/legal';
import { applyAction, claimManeman, createMatch } from '../../src/engine/match';
import type { TileId } from '../../src/engine/tiles';
import type { Action, MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { tileLabel } from '../../src/shared/names';
import { RIICHI_DISCARD_MS, type ServerMessage } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { checkText } from '../support/leaks';
import { seededRandom, sensible, type Style } from '../support/players';
import { FakeTime } from '../support/time';
import { Server, type Window } from './harness';

let server: Server;
let time: FakeTime;
let seed = '';
beforeAll(async () => {
  time = new FakeTime();
  server = await Server.start({ time, newMatch: () => ({ seed }) });
  await server.goPublic();
});
afterAll(() => server.stop());

/** Four windows and the true state of their match. Every message to every window is compared with that state. */
class Match {
  private readonly read: number[];
  private readonly shown: string[];
  messages = 0;
  /** How many times a window saw the tiles of somebody else's Open Riichi in a new message. */
  shownToOthers = 0;

  private constructor(
    readonly windows: Window[],
    public truth: MatchState,
  ) {
    this.read = windows.map((w) => w.log.length);
    this.shown = SEATS.map((seat) => JSON.stringify(viewFor(truth, seat)));
  }

  /** With `tunnel`, the host plays at this computer and the three others come from the internet. */
  static async start(matchSeed = 'integration', tunnel = false): Promise<Match> {
    seed = matchSeed;
    const windows = await server.fourSeated({ tunnel });
    await Promise.all(windows.map((w) => w.ready()));
    await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
    windows[0]!.act({ type: 'start_match' });
    for (const w of windows) await w.until(() => w.room!.phase === 'table', 'the table');
    return new Match(windows, createMatch({ seed }));
  }

  async play(seat: Seat, action: Action): Promise<void> {
    this.windows[seat]!.act({ type: 'play', decision: this.truth.decisions[seat]!, action });
    await this.expect(seat, action);
  }

  /** Follow one action in the copy, then check what each window was told about it. */
  async expect(seat: Seat, action: Action): Promise<void> {
    this.truth = claimManeman(applyAction(this.truth, seat, action));
    for (const s of SEATS) {
      const view = viewFor(this.truth, s);
      const text = JSON.stringify(view);
      if (text === this.shown[s]) continue;
      if (view.players.some((player) => player.shown && player.seat !== s)) this.shownToOthers += 1;
      this.shown[s] = text;
      const window = this.windows[s]!;
      await window.until(() => window.log.length > this.read[s]!, 'the news');
      const message = window.log[this.read[s]!++]!;
      this.messages += 1;
      if (message.type !== 'room') throw new Error(`Seat ${s} got ${JSON.stringify(message)}`);
      const { clock, ...table } = message.room.table!;
      expect(table).toEqual(JSON.parse(text));
      expect(clock === null).toBe(view.decision === null);
      this.checkSecrets(message, s);
    }
  }

  private checkSecrets(message: Extract<ServerMessage, { type: 'room' }>, seat: Seat): void {
    // The room id is random letters and digits, and now and then a part of it reads like a tile. Everyone knows the id.
    checkText(JSON.stringify(message).replaceAll(message.room.roomId, 'room'), this.truth, seat);
  }

  /** Windows whose view did not change must not have got anything at all. */
  expectNothingElse(): void {
    expect(this.windows.map((w) => w.log.length)).toEqual(this.read);
  }

  async playOut(choose: Style, seed: number): Promise<void> {
    const random = seededRandom(seed);
    while (this.truth.step.type !== 'over') {
      const seats = pendingSeats(this.truth);
      const seat = seats[Math.floor(random() * seats.length)]!;
      const forced = forcedDiscard(this.truth, seat);
      if (forced) {
        time.advance(RIICHI_DISCARD_MS);
        await this.expect(seat, forced);
      } else await this.play(seat, choose(this.windows[seat]!.room!.table!, random));
    }
  }
}

/**
 * Seeds whose matches go through both rounds to the last dealer without a bust, and one that needs two hands of the extra round.
 * A change in scoring may need others.
 */
test.each([
  [12, 'at one computer', false, { round: 1, dealer: 3 }],
  [9, 'at one computer', false, { round: 1, dealer: 3 }],
  [9, 'three of them through the tunnel', true, { round: 1, dealer: 3 }],
  [99, 'at one computer', false, { round: 2, dealer: 1 }],
])(
  'four windows play a complete hanchan (seed %i, %s), and each message holds only what its seat may see',
  { timeout: 60_000 },
  async (n, _where, tunnel, end) => {
    const match = await Match.start(`hanchan-${n}`, tunnel);
    await match.playOut(sensible, n);
    match.expectNothingElse();
    expect(match.truth).toMatchObject(end);
    expect(match.messages).toBeGreaterThan(500);
    if (n === 9) expect(match.shownToOthers).toBeGreaterThan(0);
    for (const w of match.windows) {
      const { final, decision } = w.room!.table!;
      expect(final).toEqual(match.truth.final);
      expect(decision).toBeNull();
    }
  },
);

const tooLate = (action: Action) => `Too late: your time was up, so ${tileLabel((action as { tile: TileId }).tile)} was discarded for you.`;

describe('time', () => {
  test('a timeout plays for the player, and a late or repeated click changes nothing', async () => {
    const match = await Match.start();
    const player = match.windows[0]!;
    const { hand, decision } = player.room!.table!;
    const click = { type: 'play', decision: decision!.id, action: { type: 'discard', tile: hand[0]! } } as const;
    const discarded = timeoutAction(match.truth, 0)!;

    // No window does anything, as if all of them were in the background.
    time.advance(27_999);
    match.expectNothingElse();
    time.advance(1);
    await match.expect(0, discarded);

    for (let i = 0; i < 2; i++) {
      player.act(click);
      expect(await player.next('rejected')).toMatchObject({ code: 'too_late', message: tooLate(discarded) });
    }
    expect(player.room!.table!.hand).toEqual(hand);
    expect(player.room!.table!.players[0]!.discards).toHaveLength(1);
  });

  test('a click that arrives after the deadline is late even if the timer has not run', async () => {
    const match = await Match.start();
    const player = match.windows[0]!;
    const { hand, decision } = player.room!.table!;
    const discarded = timeoutAction(match.truth, 0)!;
    time.stall(28_000);
    player.act({ type: 'play', decision: decision!.id, action: { type: 'discard', tile: hand[0]! } });
    await match.expect(0, discarded);
    expect((await player.next('rejected')).code).toBe('too_late');
  });

  test('a match goes on to its end when nobody answers at all', { timeout: 30_000 }, async () => {
    const match = await Match.start();
    const [w] = match.windows;
    for (let i = 0; i < 3_000 && !w!.room!.table!.final; i++) {
      time.advance(30_000);
      // Give the sockets a turn, so that messages do not pile up.
      if (i % 20 === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    await w!.until(() => w!.room!.table!.final !== null, 'the final result');
  });

  test('refreshing keeps the open decision and its deadline', async () => {
    const match = await Match.start();
    const before = match.windows[0]!.room!.table!;
    time.advance(8_000);
    await match.windows[0]!.close();
    time.advance(4_000);
    const back = await server.resume(match.windows[0]!);
    await back.until(() => back.room?.table !== undefined && back.room?.you === 0, 'the table');
    expect(back.room!.table).toEqual(before);
    back.act({ type: 'play', decision: before.decision!.id, action: { type: 'discard', tile: before.drawn! } });
    await back.until(() => back.room!.table!.players[0]!.discards.length === 1, 'the discard');
  });
});

test('a second window during a decision: refused at first, and after a takeover it alone can answer', async () => {
  const match = await Match.start();
  const first = match.windows[0]!;
  const before = first.room!.table!;
  const answer = { type: 'play', decision: before.decision!.id, action: { type: 'discard', tile: before.drawn! } } as const;

  const second = await server.resume(first);
  expect((await second.next('rejected')).code).toBe('seat_in_use');
  // The copy sees the room as a visitor does, and cannot play, although it holds the credential.
  expect((await second.next('room')).room).toMatchObject({ you: null, table: null });
  second.send({ v: 1, seat: 0, epoch: 1, seq: first.seated!.nextSeq + 2, ...answer });
  expect((await second.next('rejected')).code).toBe('not_seated');

  time.advance(3_000);
  const { roomId, credential } = first.seated!;
  second.send({ v: 1, type: 'resume_seat', roomId, seat: 0, credential, takeover: true });
  await second.next('seated');
  await second.until(() => second.room?.you === 0, 'the table');
  // The same decision with the same deadline.
  expect(second.room!.table).toEqual(before);
  await first.until(() => first.closeCode !== null, 'the close');
  expect(first.log.at(-1)).toEqual({ v: 1, type: 'superseded' });

  second.act(answer);
  await second.until(() => second.room!.table!.players[0]!.discards.length === 1, 'the discard');
  // Nothing that the seat sees afterwards reaches the first window.
  expect(first.log.at(-1)).toEqual({ v: 1, type: 'superseded' });
});

test('an action that was not offered is refused without a reason, and changes nothing', async () => {
  const match = await Match.start();
  const [east, south] = match.windows;
  east!.act({ type: 'play', decision: match.truth.decisions[0]!, action: { type: 'ron' } });
  const refused = await east!.next('rejected');
  expect(refused).toMatchObject({ code: 'illegal_action', message: 'That action is not available.' });
  south!.act({ type: 'play', decision: 1, action: { type: 'pass' } });
  expect((await south!.next('rejected')).code).toBe('stale_decision');
  east!.send({ v: 1, seat: 0, epoch: 1, seq: refused.nextSeq, type: 'play', decision: 1, action: { type: 'discard', tile: '5pz' } });
  expect((await east!.next('rejected')).code).toBe('bad_message');
  expect(east!.room!.table).toMatchObject(JSON.parse(JSON.stringify(viewFor(match.truth, 0))));
});
