import { expect, test } from 'vitest';
import { cleanName } from '../../src/client/name';
import { clientMessageSchema } from '../../src/shared/schema';

const ok = (message: unknown) => clientMessageSchema.safeParse(message).success;
const ready = { v: 1, type: 'set_ready', seat: 0, epoch: 0, seq: 1, ready: true };
const create = { v: 1, type: 'create_room', name: 'A', extraRound: true, timeLimit: { action: 5, reserve: 20 } };
const withTime = (action: unknown, reserve: unknown) => ({ ...create, timeLimit: { action, reserve } });

test('accepts a well-formed message', () => {
  expect(ok(ready)).toBe(true);
  expect(ok(create)).toBe(true);
  for (const [action, reserve] of [[1, 0], [60, 100], [600, 3_600]]) expect(ok(withTime(action, reserve))).toBe(true);
  expect(ok({ v: 1, type: 'join_room', roomId: 'abcdefghijkm', name: 'A' })).toBe(true);
  expect(ok({ v: 1, type: 'start_match', seat: 0, epoch: 0, seq: 1 })).toBe(true);
});

test.each([
  ['a seat outside the table', { ...ready, seat: 4 }],
  ['a missing sequence number', { ...ready, seq: undefined }],
  ['a fractional sequence number', { ...ready, seq: 1.5 }],
  ['a zero sequence number', { ...ready, seq: 0 }],
  ['an unknown field', { ...ready, admin: true }],
  ['a place for a new room', { ...create, seat: 0 }],
  ['a place for somebody who joins', { v: 1, type: 'join_room', roomId: 'abcdefghijkm', name: 'A', seat: 1 }],
  ['a seed for a new room', { ...create, seed: 'x' }],
  ['a new room without a choice about the extra round', { ...create, extraRound: undefined }],
  ['a new room without a time', { ...create, timeLimit: undefined }],
  ['a time without a reserve', withTime(5, undefined)],
  ['no time for an action', withTime(0, 20)],
  ['more than ten minutes for an action', withTime(601, 20)],
  ['a negative reserve', withTime(5, -1)],
  ['more than an hour in reserve', withTime(5, 3_601)],
  ['a part of a second', withTime(5.5, 20)],
  ['a time that is not a number', withTime('5', 20)],
  ['a seed for a match', { v: 1, type: 'start_match', seat: 0, epoch: 0, seq: 1, seed: 'x' }],
  ['an order of the seats', { v: 1, type: 'start_match', seat: 0, epoch: 0, seq: 1, order: [0, 1, 2, 3] }],
  ['a wrong type for a field', { ...ready, ready: 'yes' }],
  ['an unknown message type', { ...ready, type: 'win_now' }],
  ['an empty name', { ...create, name: '   ' }],
  ['a name that is too long', { ...create, name: 'x'.repeat(21) }],
  ['a name with a direction override', { ...create, name: 'a\u202Eb' }],
])('refuses %s', (_what, message) => {
  expect(ok(message)).toBe(false);
});

test('the client turns pasted names into names that the server accepts', () => {
  const name = cleanName('  Mina\u202E\u200B\n ' + 'x'.repeat(40));
  expect(name.startsWith('Mina')).toBe(true);
  expect(ok({ ...create, name })).toBe(true);
});
