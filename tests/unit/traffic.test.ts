/** The traffic check of the browser hanchan must catch what it is there for. Each case spoils one honest message. */
import { describe, expect, test } from 'vitest';
import { heldTiles } from '../../src/engine/legal';
import type { MatchState } from '../../src/engine/types';
import { SEATS } from '../../src/shared/seats';
import { DEFAULT_TIME, type ServerMessage } from '../../src/shared/protocol';
import { Table } from '../../src/server/table';
import { sensible } from '../support/players';
import { playMatch } from '../support/survey';
import { checkTraffic } from '../support/traffic';

type RoomMessage = Extract<ServerMessage, { type: 'room' }>;
const clock = { freeUntil: 1, deadline: 2, reserve: 3 };

/** What an honest server sends to each seat during the first hand and a half of a match. */
function honest(): { sent: string[][]; states: MatchState[] } {
  const states: MatchState[] = [];
  playMatch(7, sensible, (state) => void (state.deal < 2 && states.push(state)));
  const seats = SEATS.map((seat) => ({ seat, name: `Player ${seat}`, ai: false, ready: true, connected: true, host: seat === 0, newLinks: 0 }));
  const sent = SEATS.map((seat) => {
    const seated: ServerMessage = { v: 1, type: 'seated', roomId: 'abcdefghijkm', seat, credential: `secret-of-${'NESW'[seat]}`, nextSeq: 1 };
    const texts = [JSON.stringify(seated)];
    let last = '';
    for (const state of states) {
      // `Table.view` with a state from outside: the server's own code builds the view.
      const view = Table.prototype.view.call({ state, clock: { view: () => clock } }, seat);
      const table = { ...view, clock: view.decision ? clock : null };
      if (JSON.stringify(table) === last) continue;
      last = JSON.stringify(table);
      const room = { roomId: 'abcdefghijkm', phase: 'table' as const, epoch: 1, seats, boxes: [...SEATS], players: seats.map((s) => s.name), you: seat, mayRenew: false, ai: null, recorded: true, extraRound: true, timeLimit: DEFAULT_TIME, table };
      texts.push(JSON.stringify({ v: 1, type: 'room', now: 5, room } satisfies ServerMessage));
    }
    return texts;
  });
  return { sent, states };
}
const { sent, states } = honest();

/** Change message number `at` of South. */
function spoiled(at: number, change: (message: RoomMessage) => void): string[][] {
  const message = JSON.parse(sent[1]!.at(at)!) as RoomMessage;
  change(message);
  return sent.map((texts, seat) => (seat === 1 ? texts.with(at, JSON.stringify(message)) : texts));
}

test('honest messages pass', () => {
  expect(checkTraffic(sent, states).byType.room).toBeGreaterThan(200);
});

describe('a leak is found', () => {
  const secret = heldTiles(states[0]!.seats[0]!)[0]!;
  const link = JSON.stringify({ v: 1, type: 'seat_link', seat: 1, secret: 'secret-link', local: false } satisfies ServerMessage);
  test.each<[string, string[][], RegExp]>([
    ['a tile of another hand in an event', spoiled(1, (m) => Object.assign(m.room.table!.events.list[1]!, { tile: secret })), /view number/],
    ['a tile of another hand in the name of a player', spoiled(1, (m) => (m.room.players![0] = `Holds ${secret}`)), /hidden tile/],
    ['a new field', spoiled(1, (m) => Object.assign(m.room.table!, { waits: [1] })), /unknown field room.table.waits/],
    ['the wait of an Open Riichi', spoiled(1, (m) => Object.assign(m.room.table!.players[0]!, { openWaits: [1] })), /unknown field room.table.players\[\].openWaits/],
    ['the furiten of another player', spoiled(1, (m) => Object.assign(m.room.table!.players[0]!, { furiten: true })), /unknown field room.table.players\[\].furiten/],
    ['a furiten that is none', spoiled(1, (m) => (m.room.table!.furiten = true)), /view number/],
    ['a tile of another hand among the shown ones', spoiled(1, (m) => (m.room.table!.players[0]!.shown = [secret])), /view number/],
    ['a new field in the frame around the room', spoiled(1, (m) => Object.assign(m, { debug: 1 })), /unknown field debug/],
    ['a clock that shows that another seat is asked', spoiled(1, (m) => (m.room.table!.clock = clock)), /clock without a decision/],
    ['the view of another seat', sent.with(1, sent[0]!.with(0, sent[1]![0]!)), /somebody else/],
    ['the credential of another seat', sent.with(1, [...sent[1]!, sent[0]![0]!]), /credential of another seat/],
    ['the secret of a link that the host made', [[...sent[0]!, link], sent[1]!.with(1, sent[1]![1]!.replace('Player 0', 'secret-link')), sent[2]!, sent[3]!], /credential of another seat/],
    ['a reason in a refusal', sent.with(1, [...sent[1]!, '{"v":1,"type":"rejected","code":"illegal_action","message":"You are furiten."}']), /reason in a refusal/],
    ['a view that comes too early', sent.with(1, sent[1]!.toSpliced(3, 1)), /view number/],
    ['a view that never comes', sent.with(1, sent[1]!.slice(0, -1)), /views/],
  ])('%s', (_what, messages, reason) => {
    expect(() => checkTraffic(messages, states)).toThrow(reason);
  });
});
