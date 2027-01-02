/** AI seats over real sockets, with a program that stands in for the real one and speaks its protocol. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { applyAction, createMatch } from '../../src/engine/match';
import type { TileId } from '../../src/engine/tiles';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import type { Question } from '../../src/server/ai';
import { systemTime, type TimeSource } from '../../src/server/clock';
import type { HubOptions } from '../../src/server/hub';
import { matchLog, type HandNotes, type RecordMatch } from '../../src/server/match-log';
import { exportMatch, parseMatch, replay, summary } from '../../src/server/match-report';
import type { SeatOrder } from '../../src/server/room';
import { RIICHI_DISCARD_MS, type RoomView } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { checkText } from '../support/leaks';
import { seededRandom, sensible } from '../support/players';
import { FakeTime } from '../support/time';
import { checkTraffic } from '../support/traffic';
import { Server, type Window } from './harness';

/** The game's time runs 100 times as fast, so that a riichi does not take seconds. The program is asked in real time. */
const fastTime = (): TimeSource => {
  const start = Date.now();
  return { now: () => start + (Date.now() - start) * 100, schedule: (run, ms) => systemTime.schedule(run, ms / 100) };
};
/** Long enough for a program on a busy computer, also in fast time */
const SLOW_CLOCK = { action: 600, reserve: 3_600 };

const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0).reverse()) await close();
});

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'akakin-ai-'));
  closing.push(() => rmSync(path, { recursive: true }));
  return path;
}

/** A server whose AI behaves as `mode` says. `lines` reads what the program has got so far, and `pids` are its starts. */
async function start(mode = 'plays', options: HubOptions = {}) {
  const log = join(folder(), 'log');
  const read = (): Record<string, unknown>[] => {
    try {
      return readFileSync(log, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>);
    } catch {
      return [];
    }
  };
  const server = await Server.start({ ai: { command: process.execPath, args: ['tests/support/fake-ai.mjs', log, mode] }, aiPause: () => 0, ...options });
  closing.push(() => server.stop());
  return {
    server,
    questions: () => read().filter((line) => 'view' in line) as unknown as (Question & { id: number })[],
    pids: () => read().flatMap((line) => (typeof line.pid === 'number' ? [line.pid] : [])),
  };
}

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const eventually = (check: () => void) => expect.poll(() => (check(), true), { timeout: 8_000, interval: 20 }).toBe(true);

const names = (w: Window) => w.room!.boxes.map((seat) => w.room!.seats[seat]!.name);
async function addAi(host: Window, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    const ais = () => host.room!.seats.filter((seat) => seat.ai).length;
    const before = ais();
    host.act({ type: 'add_ai' });
    await host.until(() => ais() === before + 1, 'the AI');
  }
}

async function begin(host: Window): Promise<void> {
  await host.ready();
  const { epoch } = host.room!;
  host.act({ type: 'start_match' });
  await host.until(() => host.room!.phase === 'table' && host.room!.epoch > epoch, 'the table');
}

/** Answers everything that the window is asked until the match is over, or `stop` says so. */
async function play(person: Window, seed: number, stop: (room: RoomView) => boolean = () => false): Promise<void> {
  const random = seededRandom(seed);
  let answered = '';
  for (;;) {
    const open = () => {
      const { epoch, table } = person.room!;
      return table?.decision ? `${epoch}:${table.decision.id}` : '';
    };
    await person.until(() => person.room!.phase === 'over' || stop(person.room!) || (open() !== '' && open() !== answered), 'the next decision');
    if (person.room!.phase === 'over' || stop(person.room!)) return;
    answered = open();
    person.act({ type: 'play', decision: person.room!.table!.decision!.id, action: sensible(person.room!.table!, random) });
  }
}

describe('the room', () => {
  test('the host adds and removes AIs, which are ready at once, and a friend still gets a free place', async () => {
    const { server, pids } = await start();
    const host = await server.create();
    const roomId = host.seated!.roomId;
    const guest = await server.join(roomId, 'Guest');
    const visitor = await server.open();
    visitor.send({ v: 1, type: 'watch_room', roomId });
    await visitor.next('room');
    expect([host, guest, visitor].map((w) => w.room!.ai)).toEqual(['ready', null, null]);
    expect(pids()).toEqual([]);

    await addAi(host);
    for (const w of [host, guest, visitor]) {
      await w.until(() => names(w)[2] === 'AI 1', 'the AI');
      const seat = w.room!.boxes[2]!;
      expect(w.room!.seats[seat]).toEqual({ seat, name: 'AI 1', ai: true, ready: true, connected: true, host: false, newLinks: 0 });
      expect(w.room!.seats.filter((s) => s.ai)).toHaveLength(1);
    }
    await server.join(roomId, 'Friend');
    await host.until(() => names(host)[3] === 'Friend', 'the friend');
    host.act({ type: 'add_ai' });
    expect((await host.next('rejected')).code).toBe('room_full');

    host.act({ type: 'remove_ai', target: host.room!.boxes[2]! });
    await guest.until(() => names(guest).join() === 'P0,Guest,Friend,', 'the free seat');
    await addAi(host);
    expect(names(host)).toEqual(['P0', 'Guest', 'Friend', 'AI 1']);
    await eventually(() => expect(pids()).toHaveLength(1));
  });

  test('nobody else can add or remove one, and nobody gets the seat of one', async () => {
    const { server } = await start();
    const host = await server.create();
    const roomId = host.seated!.roomId;
    const guest = await server.join(roomId, 'Guest');
    await addAi(host);
    const ai = host.room!.boxes[2]!;
    await guest.until(() => guest.room!.seats[ai]!.ai, 'the AI');
    guest.act({ type: 'add_ai' });
    expect((await guest.next('rejected')).code).toBe('not_host');
    guest.act({ type: 'remove_ai', target: ai });
    expect((await guest.next('rejected')).code).toBe('not_host');
    guest.act({ type: 'free_seat', target: ai });
    expect((await guest.next('rejected')).code).toBe('seat_connected');
    // A person is not removed in this way.
    host.act({ type: 'remove_ai', target: guest.seat! });

    const visitor = await server.open();
    visitor.send({ v: 1, type: 'watch_room', roomId });
    await visitor.next('room');
    for (const type of ['add_ai', 'remove_ai'] as const) {
      visitor.send({ v: 1, type, seat: 0, epoch: 0, seq: 1, ...(type === 'remove_ai' ? { target: ai } : {}) });
      expect((await visitor.next('rejected')).code).toBe('not_seated');
    }
    for (const credential of ['null', 'undefined', 'AI 1']) {
      visitor.send({ v: 1, type: 'resume_seat', roomId, credential, takeover: true });
      expect((await visitor.next('rejected')).code).toBe('bad_credential');
    }
    visitor.send({ v: 1, type: 'open_link', roomId, seat: ai, secret: 'null' });
    expect((await visitor.next('rejected')).code).toBe('bad_link');

    await addAi(host);
    expect(names(host)).toEqual(['P0', 'Guest', 'AI 1', 'AI 2']);
    await guest.ready();
    await begin(host);
    // No link for it during the match either.
    host.send({ v: 1, type: 'renew_seat', seat: ai });
    expect((await host.next('rejected')).code).toBe('seat_connected');
  });

  test('hosting passes to a person, and when the last person leaves all seats are free', async () => {
    const { server } = await start();
    const host = await server.create();
    await addAi(host, 2);
    const guest = await server.join(host.seated!.roomId, 'Guest');
    host.act({ type: 'leave_seat' });
    await guest.until(() => guest.room!.seats[guest.seat!]!.host, 'the new host');
    expect(names(guest)).toEqual(['Guest', 'AI 1', 'AI 2', null]);
    expect(guest.room!.ai).toBe('ready');
    guest.act({ type: 'leave_seat' });
    await host.until(() => names(host).every((name) => name === null), 'four free seats');
    // The next one starts afresh.
    const next = await server.join(host.seated!.roomId, 'Next');
    expect(names(next)).toEqual(['Next', null, null, null]);
    expect(next.room!.seats[next.seat!]!.host).toBe(true);
  });

  test('a person cannot have the name of an AI, or one that looks like it', async () => {
    const { server } = await start();
    const host = await server.create();
    const window = await server.open();
    for (const name of ['AI 1', 'ai2', 'Al 3', 'АІ 1', 'ＡＩ １']) {
      window.send({ v: 1, type: 'join_room', roomId: host.seated!.roomId, name });
      expect((await window.next('rejected')).code).toBe('reserved_name');
      window.send({ v: 1, type: 'create_room', name, extraRound: true, timeLimit: SLOW_CLOCK });
      expect((await window.next('rejected')).code).toBe('reserved_name');
    }
    expect(server.app.openRooms()).toHaveLength(1);
    window.send({ v: 1, type: 'join_room', roomId: host.seated!.roomId, name: 'Ai' });
    await window.next('seated');
  });

  test('without a program the host is told so, and cannot add one', async () => {
    const { server } = await start('plays', { ai: undefined });
    const host = await server.create();
    const guest = await server.join(host.seated!.roomId, 'Guest');
    expect([host.room!.ai, guest.room!.ai]).toEqual(['missing', null]);
    host.act({ type: 'add_ai' });
    expect((await host.next('rejected')).code).toBe('no_ai');
  });
});

/** All states of a match, from its seed and the notes of the server. */
function statesOf(seed: string, hands: readonly HandNotes[], person: Seat): MatchState[] {
  const states = [createMatch({ seed })];
  const last = () => states.at(-1)!;
  for (const { actions } of hands) {
    for (const { seat, action } of actions) states.push(applyAction(last(), seat, action));
    // The AIs leave a result at once, and so before the person.
    for (const seat of [...SEATS.filter((s) => s !== person), person]) if (last().result) states.push(applyAction(last(), seat, { type: 'continue' }));
  }
  return states;
}

test('one person and three AIs play a match and a rematch: the draw moves them, each AI is told only what its seat may see, and the record says who played', { timeout: 90_000 }, async () => {
  const logs = folder();
  const played: HandNotes[][] = [];
  const write = matchLog(logs);
  const recordMatch: RecordMatch = (begun) => {
    const hands: HandNotes[] = [];
    played.push(hands);
    const line = write(begun);
    return (state, notes) => (hands.push(notes), line(state, notes));
  };
  const orders: SeatOrder[] = [[2, 0, 3, 1], [1, 2, 3, 0]];
  const seeds = ['ai-1', 'ai-2'];
  const { server, questions, pids } = await start('plays', {
    time: fastTime(),
    recordMatch,
    drawSeats: () => orders[played.length]!,
    // The record of a match begins before its first deal.
    newMatch: () => ({ seed: seeds[played.length - 1]! }),
  });
  const host = await server.create({ timeLimit: SLOW_CLOCK });
  await addAi(host, 3);
  const texts: string[] = [];
  host.socket.on('message', (data) => texts.push(data.toString()));

  const people: Seat[] = [];
  const counts: number[] = [];
  for (const round of [0, 1]) {
    // The AIs want a rematch without being asked.
    await host.until(() => host.room!.phase !== 'table' && host.room!.seats.filter((s) => s.ready).length === 3, 'three ready AIs');
    await begin(host);
    people.push(host.seat!);
    expect(host.room!.ai).toBe('ready');
    expect(host.room!.seats.map((s) => s.ai)).toEqual(SEATS.map((seat) => seat !== host.seat));
    await play(host, round + 1);
    counts.push(questions().length);
  }
  // First P0 sat in place 0, and after the first match in place 1.
  expect(people).toEqual([1, 0]);
  expect(pids()).toHaveLength(1);

  const asked = questions();
  const matches = seeds.map((seed, i) => statesOf(seed, played[i]!, people[i]!));
  for (const [i, states] of matches.entries()) {
    expect(states.at(-1)!.final).toEqual(i === 1 ? host.room!.table!.final : expect.anything());
    const person = people[i]!;
    // Every view that an AI seat has ever had, with the state behind it and the seat's own draws until then.
    const truth = new Map<string, { state: MatchState; draws: TileId[] }>();
    let draws: TileId[][] = [];
    let before: MatchState | null = null;
    for (const state of states) {
      if (state.deal !== before?.deal) draws = SEATS.map(() => []);
      for (const seat of SEATS) {
        const { drawn } = state.seats[seat]!;
        if (drawn && (state.deal !== before?.deal || drawn !== before.seats[seat]!.drawn)) draws[seat] = [...draws[seat]!, drawn];
        if (seat !== person) truth.set(JSON.stringify(viewFor(state, seat)), { state, draws: draws[seat]! });
      }
      before = state;
    }
    const mine = asked.slice(i === 0 ? 0 : counts[0]!, counts[i]);
    expect(mine.length).toBeGreaterThan(100);
    const open = new Set<number>();
    for (const question of mine) {
      expect(Object.keys(question).sort()).toEqual(['draws', 'events', 'id', 'view']);
      const { you, decision } = question.view;
      expect(you).not.toBe(person);
      const found = truth.get(JSON.stringify(question.view));
      if (!found) throw new Error(`Seat ${you} is not told what it sees.`);
      expect(question.draws).toEqual(found.draws);
      checkText(JSON.stringify(question), found.state, you);
      // Nothing of the line but the count and the ids of the questions says anything else.
      expect(decision).not.toBeNull();
      open.add(question.id);
      // What everybody saw: nobody's drawn tile, and no more than the public list of the table.
      for (const event of question.events) if (event.type === 'draw') expect(Object.keys(event).sort()).toEqual(['rinshan', 'seat', 'type']);
      expect(question.events[0]).toEqual({ type: 'deal', indicator: question.view.doraIndicators[0] });
    }
    expect(open.size).toBe(mine.length);
  }

  // The person got every view of their own seat and nothing else, in each match.
  const epochs = [[1, 2], [3, 4]];
  for (const [i, seat] of people.entries()) {
    const sent = texts.filter((text) => epochs[i]!.includes((JSON.parse(text) as { room?: RoomView }).room?.epoch ?? 0));
    checkTraffic(SEATS.map((s) => (s === seat ? sent : null)), matches[i]!);
  }

  const files = readdirSync(logs).sort();
  expect(files).toHaveLength(2);
  const makers = new Set<string>();
  let locked = 0;
  for (const [i, file] of files.entries()) {
    const text = readFileSync(join(logs, file), 'utf8');
    const record = parseMatch(text);
    replay(record, {
      played(before, { seat, by, ms }) {
        if (by !== 'ai' || before.step.type !== 'turn' || !before.seats[seat]!.riichi) return;
        // As long as the server takes when it discards after a riichi. Nobody sees whether the AI could have won.
        expect(ms).toBeGreaterThanOrEqual(RIICHI_DISCARD_MS);
        locked += 1;
      },
    });
    expect(record.header.ai).toEqual(SEATS.map((seat) => seat !== people[i]));
    expect(summary(record)).toMatch(/AI [123] [+-]?\d+/);
    for (const { seat, by } of record.hands.flatMap((hand) => hand.actions)) {
      makers.add(by);
      if (by === 'ai') expect(seat).not.toBe(people[i]);
      if (by === 'player') expect(seat).toBe(people[i]);
    }
    const decisions = exportMatch(record).filter((line) => line.type === 'decision');
    expect(new Set(decisions.map(({ by }) => by))).toEqual(new Set(['player', 'ai']));
    expect(decisions.every(({ seat, by }) => (by === 'ai') === (seat !== people[i]))).toBe(true);
  }
  expect([...makers]).toEqual(expect.arrayContaining(['player', 'ai', 'riichi']));
  expect(makers).not.toContain('clock');
  expect(locked).toBeGreaterThan(0);
});

describe('the pause', () => {
  /** A match in which seat 0 can begin with a discard that all of these seats may call, and nobody may win on. */
  function called(by: readonly Seat[]) {
    for (let n = 0; ; n++) {
      const seed = `called-${n}`;
      const state = createMatch({ seed });
      for (const action of state.step.options[0]!) {
        if (action.type !== 'discard') continue;
        const { step } = applyAction(state, 0, action);
        if (step.type !== 'claim' || step.options.flat().some(({ type }) => type === 'ron')) continue;
        if (SEATS.every((seat) => step.options[seat]!.length > 0 === by.includes(seat))) return { seed, action };
      }
    }
  }
  const moment = () => new Promise((resolve) => setTimeout(resolve, 50));

  test('two AIs that may call wait at the same time, and nobody hears anything before', async () => {
    const time = new FakeTime();
    const { seed, action } = called([1, 2]);
    const { server, questions } = await start('plays', { time, aiPause: () => 1_200, newMatch: () => ({ seed }) });
    const host = await server.create();
    await addAi(host, 3);
    await begin(host);
    host.act({ type: 'play', decision: host.room!.table!.decision!.id, action });
    await host.until(() => host.room!.table!.players[0]!.discards.length === 1, 'the discard');
    await eventually(() => expect(questions().map(({ view }) => view.you)).toEqual([1, 2]));
    const { length } = host.log;
    time.advance(1_199);
    await moment();
    expect(host.log).toHaveLength(length);
    time.advance(1);
    await host.until(() => host.room!.table!.active !== null, 'the next turn');
  });

  test('an AI that passes while a person still thinks is not noticed by anybody', async () => {
    const time = new FakeTime();
    const { seed, action } = called([1, 3]);
    const { server, questions } = await start('plays', { time, aiPause: () => 1_200, newMatch: () => ({ seed }) });
    const host = await server.create();
    const guest = await server.join(host.seated!.roomId, 'Guest');
    await addAi(host, 2);
    await guest.ready();
    await begin(host);
    host.act({ type: 'play', decision: host.room!.table!.decision!.id, action });
    await guest.until(() => !!guest.room!.table?.decision, 'the choice of the guest');
    await eventually(() => expect(questions().map(({ view }) => view.you)).toEqual([3]));
    await moment();
    const lengths = [host.log.length, guest.log.length];
    // The first question of this program gets a pass.
    time.advance(3_000);
    await moment();
    expect([host.log.length, guest.log.length]).toEqual(lengths);
    guest.act({ type: 'play', decision: guest.room!.table!.decision!.id, action: { type: 'pass' } });
    // So the pass of the AI was there already, and the next player draws at once.
    await host.until(() => host.room!.table!.active === 1, 'the next turn');
  });
});

describe('a program that fails', () => {
  test.each(['exit', 'old', 'wrong', 'error', 'babble', 'silent'])('"%s": the seats do what the clock would do, the match goes on, and only the host is told', { timeout: 40_000 }, async (mode) => {
    const hands: HandNotes[] = [];
    const { server, pids } = await start(mode, {
      time: fastTime(),
      aiPatienceMs: 60,
      recordMatch: () => (_, notes) => void hands.push(notes),
      newMatch: () => ({ seed: 'broken' }),
    });
    const host = await server.create({ timeLimit: { action: 5, reserve: 0 } });
    const guest = await server.join(host.seated!.roomId, 'Guest');
    await addAi(host, 2);
    await guest.ready();
    await begin(host);
    const firstHand = host.room!.table!.shuffleId;
    const next = (room: RoomView) => room.table !== null && room.table.shuffleId !== firstHand;
    await Promise.all([play(host, 1, next), play(guest, 2, next)]);

    const made = hands[0]!.actions.filter(({ seat }) => host.room!.seats[seat]!.ai);
    expect(made.length).toBeGreaterThan(5);
    expect(new Set(made.map(({ by }) => by))).toEqual(new Set(['clock']));
    const told = (w: Window) => new Set(w.log.flatMap((m) => (m.type === 'room' ? [m.room.ai] : [])));
    expect(told(host)).toContain('stopped');
    expect(told(guest)).toEqual(new Set([null]));
    expect(pids().length).toBeGreaterThan(1);
  });

  test('one that never gets ready: the match does not wait longer than the clock', async () => {
    const order: SeatOrder = [1, 0, 2, 3];
    const { server } = await start('deaf', { drawSeats: () => order });
    const host = await server.create({ timeLimit: { action: 1, reserve: 0 } });
    await addAi(host, 3);
    await begin(host);
    // The AI is the dealer. This is real time.
    await host.until(() => host.room!.table!.players[0]!.discards.length === 1, 'the discard of the clock');
    expect(host.room!.ai).toBe('stopped');
  });

  test('killed during a hand, it is started again, and the AIs play on', { timeout: 40_000 }, async () => {
    const hands: HandNotes[] = [];
    const { server, pids, questions } = await start('plays', { time: fastTime(), recordMatch: () => (_, notes) => void hands.push(notes), newMatch: () => ({ seed: 'killed' }) });
    const host = await server.create({ timeLimit: SLOW_CLOCK });
    await addAi(host, 3);
    await begin(host);
    await play(host, 1, (room) => room.table!.players.some((player) => player.discards.length >= 3));
    process.kill(pids()[0]!, 'SIGKILL');
    await host.until(() => host.room!.ai === 'stopped', 'the line for the host');
    const before = questions().length;
    await play(host, 2, (room) => room.ai === 'ready' && questions().length > before + 5);
    expect(pids()).toHaveLength(2);
    expect(alive(pids()[0]!)).toBe(false);
    // Nobody lost the match or a turn: the same one goes on to its end.
    await play(host, 3);
    expect(hands.length).toBeGreaterThan(3);
    const makers = hands.flatMap(({ actions }) => actions).map(({ by }) => by);
    expect(makers.filter((by) => by === 'clock').length).toBeLessThan(6);
  });

  test('it ends with the server', async () => {
    const { server, pids } = await start();
    await addAi(await server.create());
    await eventually(() => expect(pids()).toHaveLength(1));
    expect(alive(pids()[0]!)).toBe(true);
    await server.app.close();
    await eventually(() => expect(alive(pids()[0]!)).toBe(false));
  });
});
