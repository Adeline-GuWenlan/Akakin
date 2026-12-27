import { beforeEach, expect, test } from 'vitest';
import { Rejection, Room } from '../../src/server/room';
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
  for (const seat of SEATS) room.claim(seat, `P${seat}`);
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

test('hosting passes to a connected player when the host leaves', () => {
  seatAll();
  room.setConnected(1, false);
  act(0, { type: 'leave_seat' });
  expect(room.view(null).seats.map((s) => s.host)).toEqual([false, false, true, false]);
});

test('an empty room gives hosting to the next player who sits down', () => {
  room.claim(0, 'A');
  act(0, { type: 'leave_seat' });
  room.claim(3, 'B');
  expect(room.view(null).seats[3]!.host).toBe(true);
});

test('only an offline seat can be freed, and its credential stops working', () => {
  room.claim(0, 'A');
  const credential = room.claim(1, 'B');
  expect(codeOf(() => act(0, { type: 'free_seat', target: 1 }))).toBe('seat_connected');
  room.setConnected(1, false);
  expect(act(0, { type: 'free_seat', target: 1 })).toEqual({ unseat: 1, reason: 'freed' });
  expect(room.holdsCredential(1, credential)).toBe(false);
});

test('views never contain a credential', () => {
  const credentials = SEATS.map((seat) => room.claim(seat, `P${seat}`));
  for (const viewer of [...SEATS, null]) {
    const text = JSON.stringify(room.view(viewer));
    for (const credential of credentials) expect(text).not.toContain(credential);
  }
});
