import { beforeEach, expect, test } from 'vitest';
import { Rejection, Room, drawSeats } from '../../src/server/room';
import { chiSquareTail } from '../../src/server/shuffle-report';
import type { SeatAction } from '../../src/client/session';
import { SEATS, type Seat } from '../../src/shared/seats';

let room: Room;
beforeEach(() => {
  room = new Room('abcdefghijkm');
});

function act(seat: Seat, action: SeatAction) {
  return room.apply(seat, { v: 1, seat, epoch: room.epoch, seq: room.nextSeq(seat), ...action });
}
function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof Rejection) return error.code;
    throw error;
  }
  return 'accepted';
}
function seatAll() {
  for (const seat of SEATS) room.join(`P${seat}`);
}

test('the host needs four ready, connected players to start', () => {
  seatAll();
  for (const seat of [0, 1, 2] as const) act(seat, { type: 'set_ready', ready: true });
  expect(codeOf(() => act(0, { type: 'start_match' }))).toBe('not_ready');
  act(3, { type: 'set_ready', ready: true });
  expect(codeOf(() => act(1, { type: 'start_match' }))).toBe('not_host');
  room.setConnected(2, false);
  expect(codeOf(() => act(0, { type: 'start_match' }))).toBe('not_ready');
  room.setConnected(2, true);
  act(0, { type: 'start_match' });
  expect(room.phase).toBe('table');
  expect(room.epoch).toBe(1);
  expect(codeOf(() => act(0, { type: 'leave_seat' }))).toBe('wrong_phase');
});

test('the start draws the seats: each player moves as a whole, and the host stays the same person', () => {
  const order = [3, 0, 1, 2] as const;
  room = new Room('abcdefghijkm', { drawSeats: () => order });
  const credentials = SEATS.map((seat) => room.join(`P${seat}`).credential);
  act(0, { type: 'leave_seat' });
  credentials[0] = room.join('P0').credential;
  expect(room.host).toBe(1);
  for (const seat of SEATS) for (let i = 0; i <= seat; i++) act(seat, { type: 'set_ready', ready: true });
  expect(room.apply(1, { v: 1, type: 'start_match', seat: 1, epoch: 0, seq: 3 })).toEqual({ order });

  const { seats } = room.view(null);
  expect(seats.map(({ name }) => name)).toEqual(['P3', 'P0', 'P1', 'P2']);
  expect(seats.map(({ host }) => host)).toEqual([false, false, true, false]);
  expect(room.host).toBe(2);
  expect(room.view(0).players).toEqual(['P3', 'P0', 'P1', 'P2']);
  for (const [seat, place] of order.entries()) {
    expect(room.seatOf(credentials[place]!)).toBe(seat);
    // P1 has used one number more, for the start.
    expect(room.nextSeq(seat as Seat)).toBe(place + 2 + (place === 1 ? 1 : 0));
  }
});

test('every order of the seats is equally likely', () => {
  const counts = new Map<string, number>();
  const draws = 48_000;
  for (let i = 0; i < draws; i++) {
    const order = drawSeats().join('');
    counts.set(order, (counts.get(order) ?? 0) + 1);
  }
  expect(counts.size).toBe(24);
  const even = draws / 24;
  const chiSquare = [...counts.values()].reduce((sum, count) => sum + (count - even) ** 2 / even, 0);
  // A fair draw fails this less than once in ten million runs.
  expect(chiSquareTail(chiSquare, 23)).toBeGreaterThan(1e-7);
});

test('a message that was on its way during the draw is late, and uses up its number as any other', () => {
  room = new Room('abcdefghijkm', { drawSeats: () => [1, 2, 3, 0] });
  seatAll();
  for (const seat of SEATS) act(seat, { type: 'set_ready', ready: true });
  act(0, { type: 'start_match' });
  // P2 sits in seat 1 now.
  const late = { v: 1, type: 'leave_seat', seat: 2, epoch: 0, seq: 2 } as const;
  expect(codeOf(() => room.apply(1, late))).toBe('stale_epoch');
  expect(codeOf(() => room.apply(1, { ...late, epoch: 1, seq: 3 }))).toBe('wrong_seat');
  expect(room.nextSeq(1)).toBe(3);
  expect(room.view(null).seats[1]!.name).toBe('P2');
});

test('hosting passes to a connected player when the host leaves', () => {
  seatAll();
  room.setConnected(1, false);
  act(0, { type: 'leave_seat' });
  expect(room.view(null).seats.map((s) => s.host)).toEqual([false, false, true, false]);
});

test('an empty room gives hosting to the next player who sits down', () => {
  room.join('A');
  act(0, { type: 'leave_seat' });
  const { seat } = room.join('B');
  expect(room.view(null).seats[seat]!.host).toBe(true);
});

test('only an offline seat can be freed, and its credential stops working', () => {
  room.join('A');
  const { credential } = room.join('B');
  expect(codeOf(() => act(0, { type: 'free_seat', target: 1 }))).toBe('seat_connected');
  room.setConnected(1, false);
  expect(act(0, { type: 'free_seat', target: 1 })).toEqual({ unseat: 1, reason: 'freed' });
  expect(room.seatOf(credential)).toBeNull();
});

test('the boxes show the host first, then the others as they joined, then free places', () => {
  const shown = () => {
    const { boxes, seats } = room.view(null);
    return boxes.map((seat) => seats[seat]!.name);
  };
  room.join('A');
  room.join('B');
  expect(shown()).toEqual(['A', 'B', null, null]);
  room.join('C');
  act(1, { type: 'leave_seat' });
  expect(shown()).toEqual(['A', 'C', null, null]);
  // D gets the place that B had, and comes after C all the same.
  expect(room.join('D').seat).toBe(1);
  room.join('E');
  expect(shown()).toEqual(['A', 'C', 'D', 'E']);
  expect(codeOf(() => room.join('F'))).toBe('room_full');
  // C has joined before D, so C is the next host.
  act(0, { type: 'leave_seat' });
  expect(shown()).toEqual(['C', 'D', 'E', null]);
  expect(room.view(null).seats.find(({ host }) => host)!.name).toBe('C');
  room.join('A');
  expect(shown()).toEqual(['C', 'D', 'E', 'A']);
  for (const viewer of SEATS) expect(room.view(viewer).boxes).toEqual(room.view(null).boxes);
});

test('the draw changes neither who is the host nor the order of the boxes', () => {
  room = new Room('abcdefghijkm', { drawSeats: () => [2, 0, 3, 1] });
  seatAll();
  for (const seat of SEATS) act(seat, { type: 'set_ready', ready: true });
  act(0, { type: 'start_match' });
  const { boxes, seats } = room.view(null);
  expect(boxes.map((seat) => seats[seat]!.name)).toEqual(['P0', 'P1', 'P2', 'P3']);
});

test('views never contain a credential', () => {
  const credentials = SEATS.map((seat) => room.join(`P${seat}`).credential);
  for (const viewer of [...SEATS, null]) {
    const text = JSON.stringify(room.view(viewer));
    for (const credential of credentials) expect(text).not.toContain(credential);
  }
});
