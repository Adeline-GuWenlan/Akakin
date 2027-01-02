import { afterAll, beforeAll, expect, test } from 'vitest';
import { CLOSE_SUPERSEDED } from '../../src/shared/protocol';
import { Server } from './harness';

let server: Server;
beforeAll(async () => {
  server = await Server.start();
});
afterAll(() => server.stop());

test('two windows join at the same moment: both get in while there is room, and for the last place exactly one', async () => {
  const host = await server.create();
  const { roomId } = host.seated!;
  const race = async (names: string[]) => {
    const windows = await Promise.all(names.map(() => server.open()));
    windows.forEach((w, i) => w.send({ v: 1, type: 'join_room', roomId, name: names[i]! }));
    await Promise.all(windows.map((w) => w.until(() => w.log.some((m) => m.type !== 'room'), 'an answer')));
    return windows.map((w) => w.log.find((m) => m.type !== 'room')!);
  };
  const both = await race(['A', 'B']);
  expect(both.map((m) => m.type)).toEqual(['seated', 'seated']);
  expect(both.map((m) => m.type === 'seated' && m.seat).sort()).toEqual([1, 2]);
  const last = await race(['C', 'D']);
  expect(last.map((m) => m.type).sort()).toEqual(['rejected', 'seated']);
  expect(last.find((m) => m.type === 'rejected')).toMatchObject({ code: 'room_full' });
});

test('windows get independent credentials', async () => {
  const windows = await server.fourSeated();
  expect(new Set(windows.map((w) => w.seated!.credential)).size).toBe(4);
});

test('a window can hold only one seat', async () => {
  const host = await server.create();
  host.send({ v: 1, type: 'join_room', roomId: host.seated!.roomId, name: 'Greedy' });
  expect((await host.next('rejected')).code).toBe('already_seated');
});

test('a wrong credential gives no seat, and a right one gives its own and no other', async () => {
  const host = await server.create();
  const other = await server.join(host.seated!.roomId, 'P1');
  await host.close();
  const thief = await server.resume(host, { credential: 'nonsense', takeover: true });
  expect((await thief.next('rejected')).code).toBe('bad_credential');
  expect((await thief.next('room')).room.you).toBeNull();
  // The seat of the host is free to come back to, but not for this one.
  const again = await server.resume(host, { credential: other.seated!.credential, takeover: true });
  expect((await again.next('seated')).seat).toBe(1);
  await again.until(() => again.room?.you === 1, 'the seat');
  expect(again.room!.seats[0]!.connected).toBe(false);
});

test('a window without a seat cannot act', async () => {
  const host = await server.create();
  const visitor = await server.open();
  visitor.send({ v: 1, type: 'watch_room', roomId: host.seated!.roomId });
  await visitor.next('room');
  visitor.send({ v: 1, type: 'set_ready', seat: 0, epoch: 0, seq: 1, ready: true });
  expect((await visitor.next('rejected')).code).toBe('not_seated');
  expect(host.room!.seats[0]!.ready).toBe(false);
});

test('a seated window cannot act for another seat', async () => {
  const [host, other] = await server.fourSeated();
  other!.send({ v: 1, type: 'set_ready', seat: 0, epoch: 0, seq: 1, ready: true });
  expect(await other!.next('rejected')).toMatchObject({ code: 'wrong_seat', nextSeq: 1 });
  expect(host!.room!.seats[0]!.ready).toBe(false);
});

test('reconnecting returns to the same seat, still ready, with the sequence continued', async () => {
  const host = await server.create();
  const player = await server.join(host.seated!.roomId, 'P1');
  await player.ready();
  await player.close();
  await host.until(() => !host.room!.seats[1]!.connected, 'the offline mark');
  expect(host.room!.seats[1]).toMatchObject({ name: 'P1', ready: true });

  const back = await server.resume(player);
  expect(await back.next('seated')).toMatchObject({ seat: 1, nextSeq: 2 });
  expect((await back.next('room')).room).toMatchObject({ you: 1, seats: { 1: { ready: true, connected: true } } });
});

test('a copied credential does not control the seat while the first window is alive', async () => {
  const host = await server.create();
  const copy = await server.resume(host);
  expect((await copy.next('rejected')).code).toBe('seat_in_use');
  copy.send({ v: 1, type: 'set_ready', seat: 0, epoch: 0, seq: 1, ready: true });
  expect((await copy.next('rejected')).code).toBe('not_seated');
  await host.ready();
});

test('an explicit takeover moves the seat and shuts out the old window', async () => {
  const host = await server.create();
  const copy = await server.resume(host, { takeover: true });
  await copy.next('seated');
  await host.next('superseded');
  await host.until(() => host.closeCode !== null, 'the close');
  expect(host.closeCode).toBe(CLOSE_SUPERSEDED);
  await copy.ready();
});

test('many windows with one credential: one controls the seat', async () => {
  const host = await server.create();
  await host.close();
  const copies = await Promise.all(Array.from({ length: 5 }, () => server.resume(host)));
  await Promise.all(copies.map((w) => w.until(() => w.log.some((m) => m.type !== 'room'), 'an answer')));
  expect(copies.filter((w) => w.seated)).toHaveLength(1);
});

test('a window that no longer answers loses the seat to its refreshed self', async () => {
  const quick = await Server.start({ probeTimeoutMs: 100 });
  try {
    const frozen = await quick.create({ autoPong: false });
    const back = await quick.resume(frozen);
    expect((await back.next('seated')).seat).toBe(0);
    await back.until(() => back.room?.seats[0]!.connected === true, 'being connected');
  } finally {
    await quick.stop();
  }
});

test('the heartbeat marks a silent window offline', async () => {
  const quick = await Server.start({ heartbeatMs: 50 });
  try {
    const host = await quick.create();
    await quick.join(host.seated!.roomId, 'P1', { autoPong: false });
    await host.until(() => host.room!.seats[1]!.name !== null && !host.room!.seats[1]!.connected, 'the offline mark');
    expect(host.room!.seats[0]!.connected).toBe(true);
  } finally {
    await quick.stop();
  }
});
