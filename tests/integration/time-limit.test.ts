/** The time that whoever creates a room chooses for it. */
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DEFAULT_TIME, type TimeLimit } from '../../src/shared/protocol';
import { JUNK, rig } from '../support/deal';
import { FakeTime } from '../support/time';
import { Server, type Window } from './harness';

const LONG: TimeLimit = { action: 60, reserve: 100 };
const time = new FakeTime();
let server: Server;
beforeAll(async () => {
  // South waits for all thirteen orphans, and East, who discards one, goes bust: a match of one discard.
  const firstWall = rig({ hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' });
  server = await Server.start({ time, newMatch: () => ({ seed: 'time', firstWall }) });
});
afterAll(() => server.stop());

async function start(windows: Window[], epoch: number): Promise<void> {
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  for (const w of windows) await w.until(() => w.room!.phase === 'table' && w.room!.epoch === epoch, 'the table');
}

test('a room with 60 + 100 seconds: everybody knows it before they sit down, and a rematch has the same', async () => {
  const windows = await server.fourSeated({}, { timeLimit: LONG });
  const visitor = await server.open();
  visitor.send({ v: 1, type: 'watch_room', roomId: windows[0]!.seated!.roomId });
  expect((await visitor.next('room')).room).toMatchObject({ you: null, timeLimit: LONG });
  for (const w of windows) expect(w.room!.timeLimit).toEqual(LONG);

  const deadlines: number[] = [];
  for (const epoch of [1, 3]) {
    // So that no two deadlines are the same.
    time.advance(7);
    await start(windows, epoch);
    const east = windows[0]!.room!.table!;
    const now = time.now();
    expect(east.clock).toEqual({ freeUntil: now + 61_000, deadline: now + 161_000, reserve: 100_000 });
    deadlines.push(east.clock!.deadline);
    for (const w of windows.slice(1)) expect(w.room!.table!.clock).toBeNull();

    // Two seconds after its time, the first tile still goes where the player wants it.
    time.advance(162_999);
    windows[0]!.act({ type: 'play', decision: east.decision!.id, action: { type: 'discard', tile: '1za' } });
    const south = windows[1]!;
    await south.until(() => south.room!.table!.decision !== null, 'the offer');
    deadlines.push(south.room!.table!.clock!.deadline);
    south.act({ type: 'play', decision: south.room!.table!.decision!.id, action: { type: 'ron' } });
    for (const w of windows) {
      await w.until(() => w.room!.table!.result !== null && w.room!.table!.decision !== null, 'the result');
      w.act({ type: 'play', decision: w.room!.table!.decision!.id, action: { type: 'continue' } });
    }
    for (const w of windows) await w.until(() => w.room!.phase === 'over', 'the end');
  }

  // Each deadline was told to one seat, and to nobody else.
  deadlines.forEach((deadline, i) => {
    const told = [...windows, visitor].map((w) => JSON.stringify(w.log).includes(`${deadline}`));
    expect(told).toEqual([0, 1, 2, 3, 4].map((seat) => seat === i % 2));
  });
});

test('a room has 5 + 20 seconds if its creator changes nothing', async () => {
  expect((await server.create()).room!.timeLimit).toEqual({ action: 5, reserve: 20 });
  expect(DEFAULT_TIME).toEqual({ action: 5, reserve: 20 });
});

test('the server refuses a time that the page would not send', async () => {
  const window = await server.open();
  for (const timeLimit of [undefined, null, {}, { action: 0, reserve: 20 }, { action: 601, reserve: 20 }, { action: 5, reserve: -1 }, { action: 5, reserve: 3_601 }, { action: 5.5, reserve: 20 }, { action: '5', reserve: 20 }, { action: 5, reserve: 20, buffer: 9 }]) {
    window.send({ v: 1, type: 'create_room', name: 'A', seat: 0, extraRound: true, timeLimit });
    expect((await window.next('rejected')).code, JSON.stringify(timeLimit)).toBe('bad_message');
  }
  expect(window.seated).toBeNull();
});
