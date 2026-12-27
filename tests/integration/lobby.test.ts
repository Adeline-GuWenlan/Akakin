import { afterAll, beforeAll, expect, test } from 'vitest';
import { Server } from './harness';

let server: Server;
beforeAll(async () => {
  server = await Server.start();
});
afterAll(() => server.stop());

test('four ready players start the match, each with their own view', async () => {
  const windows = await server.fourSeated();
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  for (const [seat, w] of windows.entries()) {
    await w.until(() => w.room!.phase === 'table', 'the table');
    expect(w.room!.you).toBe(seat);
    expect(w.room!.table!.you).toBe(seat);
  }
});

test('a replayed message is refused and changes nothing', async () => {
  const host = await server.create(0);
  const first = host.act({ type: 'set_ready', ready: true });
  await host.next('room');
  host.act({ type: 'set_ready', ready: false });
  await host.next('room');
  host.send(first);
  expect(await host.next('rejected')).toMatchObject({ code: 'duplicate_or_stale_seq', nextSeq: 3 });
  expect(host.room!.seats[0]!.ready).toBe(false);
});

test('a message captured before a reconnect cannot be replayed after it', async () => {
  const host = await server.create(0);
  const first = host.act({ type: 'set_ready', ready: true });
  await host.next('room');
  host.act({ type: 'set_ready', ready: false });
  await host.next('room');
  await host.close();
  const back = await server.resume(host);
  await back.next('seated');
  back.send(first);
  expect((await back.next('rejected')).code).toBe('duplicate_or_stale_seq');
  expect(back.room!.seats[0]!.ready).toBe(false);
});

test('a gap in the sequence is refused, and the reply says how to continue', async () => {
  const host = await server.create(0);
  host.send({ v: 1, type: 'set_ready', seat: 0, epoch: 0, seq: 7, ready: true });
  expect(await host.next('rejected')).toMatchObject({ code: 'seq_gap', nextSeq: 1 });
  await host.ready();
});

test('a message from before the start is stale after it', async () => {
  const windows = await server.fourSeated();
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  const late = windows[1]!;
  await late.until(() => late.room!.phase === 'table', 'the table');
  late.send({ v: 1, type: 'set_ready', seat: 1, epoch: 0, seq: 2, ready: false });
  expect((await late.next('rejected')).code).toBe('stale_epoch');
});

test('a fifth visitor can watch the lobby but gets no seat and no table', async () => {
  const windows = await server.fourSeated();
  const { roomId } = windows[0]!.seated!;
  const fifth = await server.open();
  fifth.send({ v: 1, type: 'watch_room', roomId });
  await fifth.next('room');
  for (const seat of [0, 1, 2, 3]) {
    fifth.send({ v: 1, type: 'claim_seat', roomId, seat, name: 'Fifth' });
    expect((await fifth.next('rejected')).code).toBe('seat_taken');
  }
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  await fifth.until(() => fifth.room!.phase === 'table', 'the start');
  expect(fifth.room).toMatchObject({ you: null, table: null });
  fifth.send({ v: 1, type: 'claim_seat', roomId, seat: 0, name: 'Fifth' });
  expect((await fifth.next('rejected')).code).toBe('wrong_phase');
});

test('un-readying blocks the start again', async () => {
  const windows = await server.fourSeated();
  const host = windows[0]!;
  await Promise.all(windows.map((w) => w.ready()));
  windows[3]!.act({ type: 'set_ready', ready: false });
  await host.until(() => host.room!.seats.filter((s) => s.ready).length === 3 && !host.room!.seats[3]!.ready, 'the change');
  host.act({ type: 'start_match' });
  expect((await host.next('rejected')).code).toBe('not_ready');
  expect(host.room!.phase).toBe('lobby');
});

test('a disconnected player blocks the start', async () => {
  const windows = await server.fourSeated();
  const host = windows[0]!;
  await Promise.all(windows.map((w) => w.ready()));
  await windows[2]!.close();
  await host.until(() => !host.room!.seats[2]!.connected, 'the offline mark');
  host.act({ type: 'start_match' });
  expect((await host.next('rejected')).code).toBe('not_ready');
});

test('leaving frees the seat for someone else and kills the old credential', async () => {
  const windows = await server.fourSeated();
  const leaver = windows[1]!;
  leaver.act({ type: 'leave_seat' });
  expect((await leaver.next('unseated')).reason).toBe('left');
  await leaver.until(() => leaver.room!.you === null, 'the visitor view');
  const { roomId } = leaver.seated!;
  await server.join(roomId, 1);
  const back = await server.resume(leaver);
  expect((await back.next('rejected')).code).toBe('bad_credential');
  // The window that left can sit down again elsewhere, but every seat is taken now.
  leaver.send({ v: 1, type: 'claim_seat', roomId, seat: 1, name: 'Again' });
  expect((await leaver.next('rejected')).code).toBe('seat_taken');
});

test('an unknown room is reported', async () => {
  const visitor = await server.open();
  visitor.send({ v: 1, type: 'watch_room', roomId: 'aaaaaaaaaaaa' });
  expect((await visitor.next('rejected')).code).toBe('no_such_room');
});
