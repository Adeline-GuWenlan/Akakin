/** The seats are drawn when a match starts. Whatever a window knew before, its player keeps their place, and it sees no other hand. */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createMatch, type MatchOptions } from '../../src/engine/match';
import { viewFor } from '../../src/engine/view';
import type { SeatOrder } from '../../src/server/room';
import { SEATS, type Seat } from '../../src/shared/seats';
import { JUNK, rig } from '../support/deal';
import { checkText } from '../support/leaks';
import { FakeTime } from '../support/time';
import { Server, type Window } from './harness';

/** P1 becomes East, P2 South, P3 West, and P0, the host, North. Nobody stays, and it is not its own opposite. */
const ORDER: SeatOrder = [1, 2, 3, 0];
const AGAIN: SeatOrder = [2, 0, 3, 1];
/** South waits for all thirteen orphans. East discards one and goes bust: a match of one discard. */
const BUST: MatchOptions = { seed: 'bust', firstWall: rig({ hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' }) };
const NEXT: MatchOptions = { seed: 'next' };

let server: Server;
beforeEach(async () => {
  const [matches, orders] = [[BUST, NEXT], [ORDER, AGAIN]];
  server = await Server.start({ time: new FakeTime(), probeTimeoutMs: 300, newMatch: () => matches.shift()!, drawSeats: () => orders.shift()! });
  await server.goPublic();
});
afterEach(() => server.stop());

const atTable = (w: Window) => w.until(() => w.room?.phase === 'table' && w.room.table !== null, 'the table');

/** The windows in the order of their new seats. `host` is the one that may start. */
async function start(windows: Window[], host: Window): Promise<Window[]> {
  await Promise.all(windows.map((w) => w.ready()));
  await host.until(() => host.room!.seats.every((s) => s.ready), 'four ready');
  host.act({ type: 'start_match' });
  await Promise.all(windows.map(atTable));
  const bySeat = windows.toSorted((a, b) => a.room!.you! - b.room!.you!);
  expect(bySeat.map((w) => w.room!.you)).toEqual([...SEATS]);
  return bySeat;
}

/** Every view of a table that this window ever got belongs to the seat its player had in that match, and has nothing of the others. */
function checkViews(window: Window, seats: Partial<Record<number, Seat>>): void {
  let views = 0;
  for (const message of window.log) {
    if (message.type !== 'room' || !message.room.table) continue;
    const { epoch, table, you, roomId } = message.room;
    const seat = seats[epoch]!;
    expect([you, table.you]).toEqual([seat, seat]);
    const truth = createMatch(epoch < 3 ? BUST : NEXT);
    // The first view of a match: later ones hold what was played since.
    if (table.events.no === viewFor(truth, seat).events.no) {
      views += 1;
      expect(table.hand).toEqual(viewFor(truth, seat).hand);
      checkText(JSON.stringify(message).replaceAll(roomId, 'room'), truth, seat);
    }
  }
  expect(views).toBeGreaterThan(0);
}

/** East discards the tile that South waits for, and all four leave the result. */
async function playToTheEnd(seated: Window[]): Promise<void> {
  const decision = (w: Window) => w.room!.table!.decision!.id;
  seated[0]!.act({ type: 'play', decision: decision(seated[0]!), action: { type: 'discard', tile: '1za' } });
  await seated[1]!.until(() => seated[1]!.room!.table!.decision !== null, 'the offer');
  seated[1]!.act({ type: 'play', decision: decision(seated[1]!), action: { type: 'ron' } });
  for (const w of seated) {
    await w.until(() => w.room!.table!.result !== null && w.room!.table!.decision !== null, 'the result');
    w.act({ type: 'play', decision: decision(w), action: { type: 'continue' } });
  }
  for (const w of seated) await w.until(() => w.room!.phase === 'over', 'the end');
}

const refusal = async (window: Window) => (await window.next('rejected')).code;

async function linkFrom(maker: Window, seat: Seat): Promise<{ secret: string; local: boolean }> {
  maker.send({ v: 1, type: 'renew_seat', seat });
  return maker.next('seat_link');
}
async function openLink(seat: Seat, secret: string, roomId: string): Promise<Window> {
  const window = await server.open();
  window.send({ v: 1, type: 'open_link', roomId, seat, secret });
  return window;
}

test('everybody moves with their name, and plays on with the numbers of before, in both matches', async () => {
  const windows = await server.fourSeated();
  const first = await start(windows, windows[0]!);
  expect(first).toEqual(ORDER.map((place) => windows[place]));
  for (const w of windows) {
    expect(w.room!.players).toEqual(['P1', 'P2', 'P3', 'P0']);
    expect(w.room!.seats.map(({ host }) => host)).toEqual([false, false, false, true]);
    expect(w.log.filter(({ type }) => type === 'seated')).toHaveLength(1);
  }
  await playToTheEnd(first);
  const second = await start(windows, windows[0]!);
  expect(second).toEqual(AGAIN.map((seat) => first[seat]));
  for (const w of windows) {
    checkViews(w, { 1: first.indexOf(w) as Seat, 2: first.indexOf(w) as Seat, 3: second.indexOf(w) as Seat });
    expect(w.log.filter(({ type }) => type === 'rejected')).toEqual([]);
  }
});

test('a window that is refreshed at the start comes back to its new seat', async () => {
  const windows = await server.fourSeated();
  await start(windows, windows[0]!);
  // All it has is its credential, whether it has heard of the draw or not.
  const lost = windows[2]!;
  await lost.close();
  const back = await server.resume(lost);
  expect(await back.next('seated')).toMatchObject({ seat: 1, credential: lost.seated!.credential, nextSeq: 2 });
  await atTable(back);
  checkViews(back, { 1: 1 });
  back.act({ type: 'play', decision: 99, action: { type: 'pass' } });
  expect(await refusal(back)).toBe('stale_decision');
});

test.each(['answers', 'is silent'] as const)('the seats are drawn while a copy waits for its original, which then %s', async (what) => {
  const windows = await server.fourSeated({ autoPong: false });
  const original = windows[2]!;
  await Promise.all(windows.map((w) => w.ready()));
  await windows[0]!.until(() => windows[0]!.room!.seats.every((s) => s.ready), 'four ready');
  const asked = new Promise((resolve) => original.socket.once('ping', resolve));
  const copy = await server.resume(original);
  await asked;
  windows[0]!.act({ type: 'start_match' });
  await atTable(original);
  if (what === 'answers') original.socket.pong();
  else {
    // From now on P3 and P1 are where P2 and P3 were, and must not be taken for the original.
    expect((await copy.next('seated')).seat).toBe(1);
    await atTable(copy);
    checkViews(copy, { 1: 1 });
    await original.until(() => original.closeCode !== null, 'the close');
    for (const w of [windows[1]!, windows[3]!]) expect(w.closeCode).toBeNull();
    return;
  }
  // It is asked once more, in its new seat.
  await new Promise((resolve) => original.socket.once('ping', resolve));
  original.socket.pong();
  expect(await refusal(copy)).toBe('seat_in_use');
  expect(copy.room).toMatchObject({ you: null, table: null });
  checkViews(original, { 1: 1 });
});

test('a copy from before the draw can take over the seat of its player, and no other', async () => {
  const windows = await server.fourSeated();
  const copy = await server.resume(windows[3]!);
  expect(await refusal(copy)).toBe('seat_in_use');
  await start(windows, windows[0]!);
  copy.send({ v: 1, type: 'resume_seat', roomId: windows[3]!.seated!.roomId, credential: windows[3]!.seated!.credential, takeover: true });
  expect((await copy.next('seated')).seat).toBe(2);
  await windows[3]!.next('superseded');
  await copy.until(() => copy.room?.table != null, 'the table');
  checkViews(copy, { 1: 2 });
  for (const w of windows.slice(0, 3)) expect(w.closeCode).toBeNull();
});

test('a message that was on its way with the old seat does nothing, and the next one counts', async () => {
  const windows = await server.fourSeated();
  const [east] = await start(windows, windows[0]!);
  // P1 wanted to leave place 1 at the last moment. That is the seat of P2 now.
  east!.send({ v: 1, type: 'leave_seat', seat: 1, epoch: 0, seq: 2 });
  expect(await east!.next('rejected')).toMatchObject({ code: 'stale_epoch', nextSeq: 3 });
  east!.send({ v: 1, type: 'play', seat: 1, epoch: 1, seq: 3, decision: 1, action: { type: 'pass' } });
  expect(await east!.next('rejected')).toMatchObject({ code: 'wrong_seat', nextSeq: 3 });
  east!.send({ v: 1, type: 'play', seat: 0, epoch: 1, seq: 3, decision: east!.room!.table!.decision!.id, action: { type: 'discard', tile: '1za' } });
  await windows[0]!.until(() => windows[0]!.room!.table!.players[0]!.discards.length === 1, 'the discard');
  expect(windows[0]!.room!.seats.map(({ name, connected }) => [name, connected])).toEqual([['P1', true], ['P2', true], ['P3', true], ['P0', true]]);
});

test('a link belongs to one match: made after the draw it gives the new seat, and after the next draw nothing', async () => {
  const windows = await server.fourSeated({ tunnel: true });
  const [host] = windows;
  const first = await start(windows, host!);
  const { roomId } = host!.seated!;

  // P2, from the internet, is in seat 1.
  const lost = windows[2]!;
  await lost.close();
  await host!.until(() => !host!.room!.seats[1]!.connected, 'the offline mark');
  const { secret, local } = await linkFrom(host!, 1);
  expect(local).toBe(false);
  const back = await server.resume(lost);
  await back.next('seated');
  await atTable(back);
  first[1] = back;
  windows[2] = back;

  await playToTheEnd(first);
  const second = await start(windows, host!);
  // Seat 1 is somebody else's now, and keeps its player.
  const late = await openLink(1, secret, roomId);
  expect(await refusal(late)).toBe('bad_link');
  expect((await late.next('room')).room).toMatchObject({ you: null, table: null });
  expect(second[1]!.closeCode).toBeNull();

  // The host's seat has moved twice, and its window was still one at this computer.
  const seat = second.indexOf(host!) as Seat;
  await host!.close();
  await late.until(() => late.room!.mayRenew, 'the right to make links');
  const own = await linkFrom(late, seat);
  expect(own.local).toBe(true);
  const again = await openLink(seat, own.secret, roomId);
  expect((await again.next('seated')).seat).toBe(seat);
  await atTable(again);
  checkViews(again, { 3: seat });
  expect(again.room!.seats[seat]).toMatchObject({ name: 'P0', host: true });
});

test('somebody new in a rematch: the one who left gets nothing back, and nobody sees the hand of another', async () => {
  const windows = await server.fourSeated();
  const first = await start(windows, windows[0]!);
  await playToTheEnd(first);
  const leaver = windows[3]!;
  leaver.act({ type: 'leave_seat' });
  await leaver.next('unseated');
  const late = await server.join(leaver.seated!.roomId, 'Late');
  expect(late.room).toMatchObject({ phase: 'over', table: null, players: null });
  const now = [windows[0]!, windows[1]!, windows[2]!, late];
  const second = await start(now, windows[0]!);
  checkViews(late, { 3: second.indexOf(late) as Seat });
  for (const w of now.slice(0, 3)) checkViews(w, { 1: first.indexOf(w) as Seat, 2: first.indexOf(w) as Seat, 3: second.indexOf(w) as Seat });

  const back = await server.resume(leaver, { takeover: true });
  expect(await refusal(back)).toBe('bad_credential');
  expect((await back.next('room')).room).toMatchObject({ you: null, table: null });
  // The window that left saw the start as a visitor.
  await leaver.until(() => leaver.room!.epoch === 3, 'the news');
  expect(leaver.room).toMatchObject({ you: null, table: null });
});
