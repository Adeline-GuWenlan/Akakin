/** The host's link for a seat that has lost its window in the middle of a match. */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { SEAT_LINK_MS, type ServerMessage } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { checkText, tilesIn } from '../support/leaks';
import { createMatch } from '../../src/engine/match';
import { FakeTime } from '../support/time';
import { Server, type Window } from './harness';

let server: Server;
let time: FakeTime;
beforeEach(async () => {
  time = new FakeTime();
  server = await Server.start({ time, newMatch: () => ({ seed: 'links' }) });
  await server.goPublic();
});
afterEach(() => server.stop());

/** A match with the host at this computer and three friends from the internet. */
async function match(friends = { tunnel: true }): Promise<Window[]> {
  const windows = await server.fourSeated(friends);
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  windows[0]!.act({ type: 'start_match' });
  for (const w of windows) await w.until(() => w.room!.phase === 'table', 'the table');
  return windows;
}

const offline = (viewer: Window, seat: Seat) => viewer.until(() => !viewer.room!.seats[seat]!.connected, 'the offline mark');

async function lose(windows: Window[], seat: Seat): Promise<void> {
  await windows[seat]!.close();
  for (const [other, window] of windows.entries()) if (other !== seat && window.closeCode === null) await offline(window, seat);
}

async function linkFor(host: Window, seat: Seat): Promise<string> {
  host.send({ v: 1, type: 'renew_seat', seat });
  const link = await host.next('seat_link');
  expect(link).toEqual({ v: 1, type: 'seat_link', seat, secret: expect.stringMatching(/^[\w-]{43}$/), local: false });
  return link.secret;
}

async function openLink(roomId: string, seat: Seat, secret: string, from = { tunnel: true }): Promise<Window> {
  const window = await server.open(from);
  window.send({ v: 1, type: 'open_link', roomId, seat, secret });
  return window;
}

const refusal = async (window: Window) => (await window.next('rejected')).code;

test('a link gives the seat, its hand and its clock to a new window, once, and the old credential is dead', async () => {
  const windows = await match();
  const [host, , lost] = windows;
  const { roomId } = host!.seated!;
  const before = lost!.room!.table!;
  await lose(windows, 2);
  const others = [host!, windows[1]!, windows[3]!].map((w) => w.room!.table);
  const secret = await linkFor(host!, 2);
  time.advance(1000);

  const next = await openLink(roomId, 2, secret);
  const seated = await next.next('seated');
  expect(seated.seat).toBe(2);
  expect([secret, lost!.seated!.credential]).not.toContain(seated.credential);
  expect((await next.next('room')).room).toMatchObject({ you: 2, seats: { 2: { name: 'P2', connected: true } } });
  expect(next.room!.table).toEqual(before);
  for (const [i, w] of [host!, windows[1]!, windows[3]!].entries()) {
    await w.until(() => w.room!.seats[2]!.connected, 'the return');
    expect(w.room!.table).toEqual(others[i]);
  }

  // Neither the link nor the old credential works while the new window is there, or after it.
  const again = await openLink(roomId, 2, secret);
  expect(await refusal(again)).toBe('bad_link');
  expect((await again.next('room')).room).toMatchObject({ you: null, table: null });
  expect(await refusal(await server.resume(lost!, { takeover: true }))).toBe('bad_credential');
  await next.close();
  await offline(host!, 2);
  expect(await refusal(await openLink(roomId, 2, secret))).toBe('bad_link');
  expect(await refusal(await server.resume(lost!))).toBe('bad_credential');
  // The new window has a credential like any other.
  expect((await (await server.resume(next)).next('seated')).seat).toBe(2);
});

test('of two windows that open a link at the same time, one gets the seat', async () => {
  const windows = await match();
  await lose(windows, 1);
  const secret = await linkFor(windows[0]!, 1);
  const both = await Promise.all([1, 2].map(() => openLink(windows[0]!.seated!.roomId, 1, secret)));
  await Promise.all(both.map((w) => w.until(() => w.log.some((m) => m.type === 'seated' || m.type === 'rejected'), 'an answer')));
  expect(both.filter((w) => w.seated)).toHaveLength(1);
});

test('an online seat gets no link, and its player ends an open link by coming back', async () => {
  const windows = await match();
  const [host, friend] = windows;
  host!.send({ v: 1, type: 'renew_seat', seat: 1 });
  expect(await refusal(host!)).toBe('seat_connected');
  expect(host!.room!.seats[1]!.newLinks).toBe(0);

  await lose(windows, 1);
  const secret = await linkFor(host!, 1);
  const back = await server.resume(friend!);
  await back.next('seated');
  expect(await refusal(await openLink(host!.seated!.roomId, 1, secret))).toBe('bad_link');
  // Not even after that player has gone again.
  await back.close();
  await host!.until(() => !host!.room!.seats[1]!.connected && host!.room!.seats[1]!.newLinks === 1, 'the offline mark');
  expect(await refusal(await openLink(host!.seated!.roomId, 1, secret))).toBe('bad_link');
});

test('a link lasts ten minutes, and a newer one replaces it', async () => {
  const windows = await match();
  const { roomId } = windows[0]!.seated!;
  await lose(windows, 3);
  const first = await linkFor(windows[0]!, 3);
  const second = await linkFor(windows[0]!, 3);
  expect(await refusal(await openLink(roomId, 3, first))).toBe('bad_link');
  expect(await refusal(await openLink(roomId, 2, second))).toBe('bad_link');
  time.stall(SEAT_LINK_MS);
  expect(await refusal(await openLink(roomId, 3, second))).toBe('bad_link');
  const third = await linkFor(windows[0]!, 3);
  time.stall(SEAT_LINK_MS - 1);
  await (await openLink(roomId, 3, third)).next('seated');
});

test('only the host can make a link: nobody from the internet, and no other local window while the host is there', async () => {
  const windows = await match();
  const [host, friend] = windows;
  const { roomId } = host!.seated!;
  await lose(windows, 3);
  const watch = async (from?: { tunnel: boolean }) => {
    const window = await server.open(from);
    window.send({ v: 1, type: 'watch_room', roomId });
    await window.next('room');
    return window;
  };
  const [stranger, local] = [await watch({ tunnel: true }), await watch()];
  for (const window of [friend!, stranger, local]) {
    expect(window.room!.mayRenew).toBe(false);
    window.send({ v: 1, type: 'renew_seat', seat: 3 });
    expect(await refusal(window)).toBe('not_host');
  }
  expect(host!.room!.mayRenew).toBe(true);
  expect(host!.room!.seats[3]!.newLinks).toBe(0);

  // The host has lost their own seat, so a new window at this computer may help. One from the internet still may not.
  await host!.close();
  await local.until(() => local.room!.mayRenew, 'the right to make links');
  expect(friend!.room!.mayRenew).toBe(false);
  local.send({ v: 1, type: 'renew_seat', seat: 0 });
  const link = await local.next('seat_link');
  expect(link).toMatchObject({ seat: 0, local: true });
  const back = await server.open();
  back.send({ v: 1, type: 'open_link', roomId, seat: 0, secret: link.secret });
  await back.next('seated');
  await local.until(() => !local.room!.mayRenew, 'the end of that right');
  await back.until(() => back.room?.mayRenew === true, 'the right to make links');
});

test('there are no links before the match', async () => {
  const [host, friend] = await server.fourSeated({ tunnel: true });
  await friend!.close();
  await offline(host!, 1);
  expect(host!.room!.mayRenew).toBe(false);
  host!.send({ v: 1, type: 'renew_seat', seat: 1 });
  expect(await refusal(host!)).toBe('not_host');
});

test('everybody hears of a new link, only the host gets its secret, and nobody sees a tile too many', async () => {
  const windows = await match();
  const truth = createMatch({ seed: 'links' });
  await lose(windows, 2);
  const secret = await linkFor(windows[0]!, 2);
  for (const seat of [0, 1, 3] as const) {
    await windows[seat]!.until(() => windows[seat]!.room!.seats[2]!.newLinks === 1, 'the news of the link');
  }
  const next = await openLink(windows[0]!.seated!.roomId, 2, secret);
  await next.next('seated');
  await next.next('room');
  const wrong = await openLink(windows[0]!.seated!.roomId, 1, secret);
  expect(await refusal(wrong)).toBe('bad_link');
  await wrong.next('room');

  const texts = (window: Window, keep: (m: ServerMessage) => boolean) => window.log.filter(keep).map((m) => JSON.stringify(m)).join('\n');
  const { roomId } = windows[0]!.seated!;
  for (const seat of SEATS) {
    const window = seat === 2 ? next : windows[seat]!;
    checkText(texts(window, (m) => m.type === 'room').replaceAll(roomId, 'room'), truth, seat);
    expect(texts(window, (m) => m.type !== 'seat_link')).not.toContain(secret);
    expect(window.log.some((m) => m.type === 'seat_link')).toBe(seat === 0);
  }
  expect(tilesIn(texts(wrong, (m) => m.type === 'room').replaceAll(roomId, 'room')).size).toBe(0);
});
