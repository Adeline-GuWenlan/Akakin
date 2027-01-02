/** What happens to a room when its match is over. Time is a number here, so a whole match passes at once. */
import { expect, test } from 'vitest';
import type { SeatAction } from '../../src/client/session';
import { Rejection, Room, type SeatOrder } from '../../src/server/room';
import { SEATS, type Seat } from '../../src/shared/seats';
import { inPlace } from '../support/draw';

function act(room: Room, seat: Seat, action: SeatAction): string {
  try {
    room.apply(seat, { v: 1, seat, epoch: room.epoch, seq: room.nextSeq(seat), ...action });
    return 'accepted';
  } catch (error) {
    if (error instanceof Rejection) return error.code;
    throw error;
  }
}

/** A room whose first match has just ended, because nobody ever answered. */
function finished(drawSeats: () => SeatOrder = inPlace) {
  let now = 0;
  let matches = 0;
  const room = new Room('abcdefghijkm', { now: () => now, newMatch: () => ({ seed: `match-${(matches += 1)}` }), drawSeats });
  for (const seat of SEATS) room.join(`P${seat}`);
  for (const seat of SEATS) act(room, seat, { type: 'set_ready', ready: true });
  expect(act(room, 0, { type: 'start_match' })).toBe('accepted');
  const first = room.view(0).table!.hand;
  for (let i = 0; i < 5_000 && room.phase === 'table'; i++) {
    now += 30_000;
    room.expire();
  }
  return { room, first };
}

test('the end of the match is a new phase: nobody is ready, and everybody still sees the final result', () => {
  const { room } = finished();
  expect(room.phase).toBe('over');
  expect(room.epoch).toBe(2);
  expect(room.nextDeadline()).toBeNull();
  for (const seat of SEATS) {
    const view = room.view(seat);
    expect(view.table!.final!.standings).toHaveLength(4);
    expect(view.players).toEqual(['P0', 'P1', 'P2', 'P3']);
    expect(view.seats[seat]!.ready).toBe(false);
  }
  expect(act(room, 0, { type: 'play', decision: 1, action: { type: 'continue' } })).toBe('wrong_phase');
});

test('a rematch needs four connected players who agree, and is a new match', () => {
  const { room, first } = finished();
  for (const seat of [0, 1, 2] as const) act(room, seat, { type: 'set_ready', ready: true });
  expect(act(room, 0, { type: 'start_match' })).toBe('not_ready');
  act(room, 3, { type: 'set_ready', ready: true });
  expect(act(room, 1, { type: 'start_match' })).toBe('not_host');
  expect(act(room, 0, { type: 'start_match' })).toBe('accepted');
  expect(room.phase).toBe('table');
  expect(room.epoch).toBe(3);
  const { table } = room.view(0);
  expect(table).toMatchObject({ round: 0, dealer: 0, honba: 0, bets: 0, result: null, final: null });
  expect(table!.players.map((p) => [p.points, p.chips])).toEqual(SEATS.map(() => [25_000, 20]));
  expect(table!.hand).not.toEqual(first);
});

test('each match of a room draws its own seats', () => {
  const orders = [[1, 2, 3, 0], [2, 0, 3, 1]] as const;
  let draws = 0;
  const { room } = finished(() => orders[draws++]!);
  const names = ['P1', 'P2', 'P3', 'P0'];
  expect(room.view(0).players).toEqual(names);
  expect(room.host).toBe(3);
  for (const seat of SEATS) act(room, seat, { type: 'set_ready', ready: true });
  expect(act(room, 3, { type: 'start_match' })).toBe('accepted');
  expect(draws).toBe(2);
  expect(room.view(0).players).toEqual(orders[1].map((seat) => names[seat]));
  expect(room.view(null).seats.find(({ host }) => host)!.name).toBe('P0');
});

test('a newcomer gets the seat but nothing from the match before', () => {
  const { room } = finished();
  room.setConnected(2, false);
  expect(act(room, 1, { type: 'free_seat', target: 2 })).toBe('accepted');
  expect(room.view(null).table).toBeNull();
  expect(room.join('New').seat).toBe(2);
  expect(room.view(2)).toMatchObject({ table: null, players: null, phase: 'over' });
  expect(room.view(1).players![2]).toBe('P2');
  expect(room.view(1).seats[2]!.name).toBe('New');
});
