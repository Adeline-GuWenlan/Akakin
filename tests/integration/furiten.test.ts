/** The same hand through real sockets twice: once East misses a win, and once it has nothing. The three others must not notice. */
import { afterAll, expect, test } from 'vitest';
import type { TileId } from '../../src/engine/tiles';
import type { Action } from '../../src/engine/types';
import { DEAD_WALL } from '../../src/engine/wall';
import type { TableView } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { rig } from '../support/deal';
import { FakeTime } from '../support/time';
import { Server, type Window } from './harness';

/** East and North wait for 1s 4s. South holds 1s. */
const FURITEN = rig({
  hands: ['234678m234p23s88s', '1s258m147p36s1235z', '8s369m28p14s1236z', '345m678m345p23s99s'],
  draws: '9m 9p 9p 9s 9s 7z',
  dora: '7p',
  bury: '147m36p7s1234567z',
});
/** East has got 13 tiles from the end of the wall instead, and they have nothing to do with the others. */
const NOTHING = FURITEN.map((tile, i, wall) => (i < 13 ? wall[DEAD_WALL - 1 - i]! : i >= DEAD_WALL - 13 && i < DEAD_WALL ? wall[DEAD_WALL - 1 - i]! : tile));

const servers: Server[] = [];
afterAll(() => Promise.all(servers.map((server) => server.stop())));

const turnOf = (seat: Seat) => (table: TableView) => table.active === seat;

class Played {
  private constructor(readonly windows: Window[]) {}

  static async start(firstWall: TileId[]): Promise<Played> {
    const server = await Server.start({ time: new FakeTime(), newMatch: () => ({ seed: 'twin', firstWall }) });
    servers.push(server);
    const windows = await server.fourSeated();
    await Promise.all(windows.map((window) => window.ready()));
    await windows[0]!.until(() => windows[0]!.room!.seats.every(({ ready }) => ready), 'four ready');
    windows[0]!.act({ type: 'start_match' });
    for (const window of windows) await window.until(() => window.room!.phase === 'table', 'the table');
    return new Played(windows);
  }

  table = (seat: Seat) => this.windows[seat]!.room!.table!;
  /** What the window of this seat got since the match began. The names of room and shuffle are random. */
  messages = (seat: Seat): string[] =>
    this.windows[seat]!.log.flatMap((message) =>
      message.type === 'room' && !message.room.table ? [] : [message.type === 'room' ? JSON.stringify(message).replaceAll(message.room.roomId, 'room').replaceAll(message.room.table!.shuffleId, 'shuffle') : message.type],
    ).filter((text) => text.startsWith('{'));

  async play(seat: Seat, action: Action, seen: (table: TableView) => boolean, by: readonly Seat[] = SEATS): Promise<void> {
    const window = this.windows[seat]!;
    await window.until(() => window.room!.table!.decision !== null, 'the decision');
    window.act({ type: 'play', decision: window.room!.table!.decision!.id, action });
    for (const each of by) await this.windows[each]!.until(() => seen(this.table(each)), 'the news');
  }
  discard = (seat: Seat, tile: TileId, seen: (table: TableView) => boolean) => this.play(seat, { type: 'discard', tile }, seen);
}

test('the three others get byte for byte the same messages, and as many, whether East is furiten or not', async () => {
  const [furiten, nothing] = [await Played.start(FURITEN), await Played.start(NOTHING)];
  expect(furiten.table(0).hand).not.toEqual(nothing.table(0).hand);
  const same = () => {
    for (const seat of [1, 2, 3] as const) expect(furiten.messages(seat), `seat ${seat}`).toEqual(nothing.messages(seat));
  };
  const counts = (match: Played) => match.windows.map(({ log }) => log.length);
  const gone = (table: TableView) => table.players[1]!.discards.length === 1;

  const tile = furiten.table(1).hand.find((one) => one.startsWith('1s'))!;
  for (const match of [furiten, nothing]) {
    await match.discard(0, match.table(0).drawn!, turnOf(1));
    await match.discard(1, tile, gone);
  }
  const ron = (match: Played, seat: Seat) => match.table(seat).decision?.actions.some(({ type }) => type === 'ron') ?? false;
  expect([furiten, nothing].map((match) => SEATS.map((seat) => ron(match, seat)))).toEqual([[true, false, false, true], [false, false, false, true]]);
  same();

  // East passes while North still thinks: only East hears something, and not that it is furiten.
  const before = counts(furiten);
  await furiten.play(0, { type: 'pass' }, (table) => table.decision === null, [0]);
  expect(furiten.table(0).furiten).toBe(false);
  // A round trip, so that anything sent to the others would be here now.
  for (const window of furiten.windows.slice(1)) {
    window.socket.ping();
    await new Promise((resolve) => window.socket.once('pong', resolve));
  }
  expect(counts(furiten)).toEqual(before.map((count, seat) => count + (seat === 0 ? 1 : 0)));

  for (const match of [furiten, nothing]) await match.play(3, { type: 'pass' }, turnOf(2));
  expect(furiten.table(0).furiten).toBe(true);
  expect(nothing.table(0).furiten).toBe(false);
  // The same news for East as for everybody: the next turn.
  expect(counts(furiten)[0]).toBe(before[0]! + 2);
  same();

  // Somebody who tries the Ron all the same is refused without a word about the reason.
  furiten.windows[0]!.act({ type: 'play', decision: 2, action: { type: 'ron' } });
  expect(await furiten.windows[0]!.next('rejected')).toMatchObject({ code: 'stale_decision', message: 'That decision is already closed.' });

  for (const match of [furiten, nothing]) {
    await match.discard(2, match.table(2).drawn!, turnOf(3));
    await match.discard(3, match.table(3).drawn!, turnOf(0));
    expect(match.table(0).furiten).toBe(false);
  }
  same();
  for (const seat of [1, 2] as const) expect(furiten.messages(seat).join()).not.toMatch(/"furiten":(?!false)/);
});
