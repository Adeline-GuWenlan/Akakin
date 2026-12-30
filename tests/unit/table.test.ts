/** The 20+5 clock and what happens when it runs out. No test waits: every call gets the time. */
import { describe, expect, test } from 'vitest';
import type { Action } from '../../src/engine/types';
import { DecisionClock, type Asked } from '../../src/server/clock';
import { Table } from '../../src/server/table';
import { SEATS, type Seat } from '../../src/shared/seats';
import { COPIED, JUNK, rig, type Deal } from '../support/deal';

const table = (hands: Deal['hands'] = [...JUNK] as Deal['hands'], draws = '9p 9p 9s 9s') =>
  new Table({ seed: 'secret', firstWall: rig({ hands, draws }) }, 0);
const everything = (t: Table) => JSON.stringify(SEATS.map((seat) => t.view(seat)));
const decision = (t: Table, seat: Seat) => t.view(seat).decision!.id;
const drawn = (t: Table, seat: Seat): Action => ({ type: 'discard', tile: t.view(seat).drawn! });

describe('the clock', () => {
  const asked = (id: number, seat = 0): (Asked | null)[] => SEATS.map((s) => (s === seat ? { id, kind: 'choice' } : null));

  test('five seconds of each decision are free, and the rest comes out of the reserve', () => {
    const clock = new DecisionClock();
    clock.update(asked(1), 0);
    expect(clock.view(0)).toEqual({ freeUntil: 5_000, deadline: 25_000, reserve: 20_000 });
    clock.update(asked(2), 5_000);
    expect(clock.view(0)).toEqual({ freeUntil: 10_000, deadline: 30_000, reserve: 20_000 });
    clock.update(asked(3), 12_000);
    expect(clock.view(0)).toEqual({ freeUntil: 17_000, deadline: 35_000, reserve: 18_000 });
    clock.update(asked(4), 35_000);
    expect(clock.view(0)).toEqual({ freeUntil: 40_000, deadline: 40_000, reserve: 0 });
  });

  test('each seat has its own reserve, which is full again in the next hand', () => {
    const clock = new DecisionClock();
    clock.update(asked(1, 0), 0);
    clock.update(asked(1, 1), 15_000);
    expect(clock.view(0)).toBeNull();
    expect(clock.view(1)!.reserve).toBe(20_000);
    clock.update(asked(2, 0), 15_000);
    expect(clock.view(0)!.reserve).toBe(10_000);
    clock.newHand();
    expect(clock.view(0)!.reserve).toBe(20_000);
  });

  test('news about other seats does not restart a running decision', () => {
    const clock = new DecisionClock();
    clock.update([{ id: 1, kind: 'choice' }, { id: 1, kind: 'choice' }, null, null], 0);
    clock.update([null, { id: 1, kind: 'choice' }, null, null], 4_000);
    expect(clock.view(1)!.deadline).toBe(25_000);
  });
});

describe('a turn that runs out', () => {
  test('discards the drawn tile at the deadline and not earlier', () => {
    const t = table();
    const before = everything(t);
    expect(t.nextDeadline()).toBe(25_000);
    expect(t.expire(24_999)).toBe(false);
    expect(everything(t)).toBe(before);
    const tile = t.view(0).drawn;
    expect(t.expire(25_000)).toBe(true);
    expect(t.view(2).players[0]!.discards).toMatchObject([{ tile, drawn: true }]);
    expect(t.view(1).active).toBe(1);
  });

  test('a late answer changes nothing, even if no timer has fired yet', () => {
    const t = table();
    const other = t.view(0).hand[0]!;
    const id = decision(t, 0);
    expect(t.play(0, id, { type: 'discard', tile: other }, 25_000)).toBe('stale');
    expect(t.view(0).players[0]!.discards).toHaveLength(1);
    expect(t.view(0).hand).toContain(other);
    const after = everything(t);
    expect(t.play(0, id, { type: 'discard', tile: other }, 25_001)).toBe('stale');
    expect(everything(t)).toBe(after);
  });

  test('a repeated answer, or one for another decision, changes nothing', () => {
    const t = table();
    const id = decision(t, 0);
    const action = drawn(t, 0);
    expect(t.play(0, id + 1, action, 100)).toBe('stale');
    expect(t.play(0, id, action, 100)).toBe('applied');
    const after = everything(t);
    expect(t.play(0, id, action, 100)).toBe('stale');
    expect(everything(t)).toBe(after);
  });

  test('after a call, a legal tile is discarded', () => {
    const t = table(['4p147m39p147s1234z', '4567p19m19s12345z', '369m28p147s12367z', JUNK[3]]);
    t.play(0, decision(t, 0), { type: 'discard', tile: '4pa' }, 0);
    const chi = t.view(1).decision!.actions.find((a) => a.type === 'chi' && a.tiles.join() === '5pa,6pa')!;
    t.play(1, decision(t, 1), chi, 1_000);
    expect(t.view(1).drawn).toBeNull();
    t.expire(26_000);
    // 5z is the last ordinary tile in the hand.
    expect(t.view(0).players[1]!.discards).toMatchObject([{ tile: '5za', drawn: false }]);
  });
});

describe('after a riichi', () => {
  /** East is ready for 4s 7s after discarding 9m. `next` is its following draw. */
  const riichi = (next: string, east = '234678m234p56s88s') => {
    const hands: Deal['hands'] = [east, '258m147p369s1235z', '369m28p147s12367z', '19m369p28s123567z'];
    const t = table(hands, `9m 1p 9p 9s ${next}`);
    t.play(0, decision(t, 0), { type: 'riichi', tile: t.view(0).drawn!, open: false }, 0);
    for (const seat of [1, 2, 3] as const) t.play(seat, decision(t, seat), drawn(t, seat), 0);
    expect(t.view(0)).toMatchObject({ active: 0, drawn: expect.stringContaining(next) });
    return t;
  };

  test('the server discards the drawn tile after a second, and asks and accepts nothing before', () => {
    const t = riichi('1z');
    const tile = t.view(0).drawn!;
    expect(t.view(0)).toMatchObject({ decision: null, clock: null });
    // The others see the draw for as long.
    expect(t.view(2).players[0]).toMatchObject({ hasDrawn: true, riichi: 'riichi', stick: true, points: 24_000 });
    const before = everything(t);
    for (const id of [1, 2, 3]) {
      expect(t.play(0, id, { type: 'discard', tile }, 500)).toBe('stale');
      expect(t.play(0, id, { type: 'discard', tile: t.view(0).hand[0]! }, 500)).toBe('stale');
    }
    expect(t.expire(999)).toBe(false);
    expect(everything(t)).toBe(before);
    expect(t.nextDeadline()).toBe(1_000);
    expect(t.expire(1_000)).toBe(true);
    expect(t.view(2).players[0]!.discards.at(-1)).toMatchObject({ tile, drawn: true });
    expect(t.view(2).active).toBe(1);
  });

  test('a win and a closed kan are still the choice of the player, with the usual time', () => {
    const win = riichi('4s');
    expect(win.view(0).decision!.actions).toEqual([{ type: 'tsumo' }, { type: 'discard', tile: win.view(0).drawn }]);
    expect(win.view(0).clock).toMatchObject({ freeUntil: 5_000, deadline: 25_000 });
    const kan = riichi('4z', '4zg44z678m234p56s88s');
    expect(kan.view(0).decision!.actions.map((a) => a.type)).toEqual(['ankan', 'discard']);
  });
});

describe('Maneman', () => {
  /** Nobody answers until South could win on the 8p of `from`. */
  const until = (from: Seat) => {
    const t = table(COPIED.hands, COPIED.draws);
    const offered = () => t.view(1).decision?.actions.some((action) => action.type === 'ron');
    const passing = () => t.view(from).players[from]!.discards.length < 6;
    while (passing() || !offered()) t.expire(t.nextDeadline()!);
    return t;
  };

  test('nobody is asked: it waits only for a Ron on the same discard, and a timeout does not lose it', () => {
    const t = until(2);
    for (const seat of [0, 2, 3] as const) {
      expect(t.view(seat)).toMatchObject({ decision: null, clock: null, active: null, result: null });
    }
    expect(t.play(2, 1, { type: 'pass' }, 0)).toBe('stale');
    t.expire(t.nextDeadline()!);
    expect(t.view(0).result).toMatchObject({
      reason: 'maneman',
      special: [{ seat: 2, from: 0, limit: 'mangan' }],
      pointDeltas: [-8_000, 0, 8_000, 0],
    });
  });

  test('a Ron on the same discard goes first', () => {
    const t = until(2);
    expect(t.play(1, decision(t, 1), { type: 'ron' }, t.nextDeadline()! - 1)).toBe('applied');
    expect(t.view(2).result).toMatchObject({ reason: 'win', wins: [{ seat: 1, from: 2 }] });
  });

  test('without a Ron it is settled together with the discard', () => {
    const t = table([...JUNK], COPIED.draws);
    while (!t.view(0).result) t.expire(t.nextDeadline()!);
    expect(t.view(0).result!.reason).toBe('maneman');
    expect(t.view(0).players.map((player) => player.discards.length)).toEqual([6, 6, 6, 5]);
  });
});

test('a claim that runs out is passed, and only its owner learns about it before', () => {
  const t = table(['4p147m39p147s1234z', '56p19m19s1234567z', '369m28p147s12367z', JUNK[3]].map((h) => h.replace('1234567z', '1123456z')) as Deal['hands']);
  t.play(0, decision(t, 0), { type: 'discard', tile: '4pa' }, 0);
  expect(t.view(1).decision!.actions.map((a) => a.type)).toEqual(['chi', 'pass']);
  for (const seat of [0, 2, 3] as const) {
    expect(t.view(seat)).toMatchObject({ decision: null, clock: null, active: null });
  }
  t.expire(25_000);
  expect(t.view(1)).toMatchObject({ active: 1, drawn: expect.any(String) });
  // The whole reserve is used, so the new turn has only its five free seconds.
  expect(t.view(1).clock).toEqual({ freeUntil: 30_000, deadline: 30_000, reserve: 0 });
});

test('a result screen closes by itself, and the next hand starts with a full reserve', () => {
  const nine = ['19m19p19s1234z258m', '147m369p258s1235z', '369m28p147s12367z', '147m369p28s23567z'] as Deal['hands'];
  const t = table(nine, '8p');
  expect(t.play(0, decision(t, 0), { type: 'nine-terminals' }, 20_000)).toBe('applied');
  expect(t.view(3).result!.reason).toBe('nine-terminals');
  expect(t.play(2, decision(t, 2), { type: 'continue' }, 21_000)).toBe('applied');
  expect(t.view(2).decision).toBeNull();
  expect(t.expire(94_999)).toBe(false);
  expect(t.expire(95_000)).toBe(true);
  expect(t.view(0)).toMatchObject({ result: null, honba: 1, clock: { deadline: 120_000, reserve: 20_000 } });
});

test('an action that is not offered is refused without a reason', () => {
  const t = table();
  const before = everything(t);
  expect(t.play(0, decision(t, 0), { type: 'tsumo' }, 0)).toBe('illegal');
  expect(t.play(0, decision(t, 0), { type: 'ron' }, 0)).toBe('illegal');
  expect(everything(t)).toBe(before);
});
