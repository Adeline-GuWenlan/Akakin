/** The clock and what happens when it runs out. No test waits: every call gets the time. */
import { describe, expect, test } from 'vitest';
import type { Action } from '../../src/engine/types';
import { DecisionClock, type Asked } from '../../src/server/clock';
import { Table } from '../../src/server/table';
import type { TimeLimit } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { COPIED, JUNK, rig, type Deal } from '../support/deal';

const table = (hands: Deal['hands'] = [...JUNK] as Deal['hands'], draws = '9p 9p 9s 9s') =>
  new Table({ seed: 'secret', firstWall: rig({ hands, draws }) }, 0);
const everything = (t: Table) => JSON.stringify(SEATS.map((seat) => t.view(seat)));
const decision = (t: Table, seat: Seat) => t.view(seat).decision!.id;
const drawn = (t: Table, seat: Seat): Action => ({ type: 'discard', tile: t.view(seat).drawn! });

describe('the clock', () => {
  const asked = (id: number, seat = 0): (Asked | null)[] => SEATS.map((s) => (s === seat ? { id, kind: 'choice' } : null));

  /** The reserve after one decision that took this long. */
  const left = (ms: number, limit?: TimeLimit) => {
    const clock = new DecisionClock(limit);
    clock.update(asked(1), 0);
    clock.update(asked(2), ms);
    return clock.view(0)!.reserve;
  };

  test('one second and then five are free, and only the rest comes out of the reserve', () => {
    const clock = new DecisionClock();
    clock.update(asked(1), 0);
    expect(clock.view(0)).toEqual({ freeUntil: 6_000, deadline: 26_000, reserve: 20_000 });
    clock.update(asked(2), 6_000);
    expect(clock.view(0)).toEqual({ freeUntil: 12_000, deadline: 32_000, reserve: 20_000 });
    clock.update(asked(3), 14_000);
    expect(clock.view(0)).toEqual({ freeUntil: 20_000, deadline: 38_000, reserve: 18_000 });
    clock.update(asked(4), 38_000);
    expect(clock.view(0)).toEqual({ freeUntil: 44_000, deadline: 44_000, reserve: 0 });
  });

  test('an answer in the first second costs nothing, and later ones cost what goes beyond, to the millisecond', () => {
    for (const ms of [0, 1, 999, 1_000, 6_000]) expect(left(ms), `${ms}`).toBe(20_000);
    expect(left(6_001)).toBe(19_999);
    expect(left(25_999)).toBe(1);
    // The two seconds at the end belong to no reserve.
    for (const ms of [26_000, 27_999, 28_000]) expect(left(ms), `${ms}`).toBe(0);
  });

  test('the server acts two seconds after the time of a choice is up, but at once when a result or a riichi is', () => {
    const at = (kind: Asked['kind']) => {
      const clock = new DecisionClock();
      clock.update([null, { id: 1, kind }, null, null], 0);
      return [clock.view(1)!.deadline, clock.first()];
    };
    expect(at('choice')).toEqual([26_000, { seat: 1, at: 28_000 }]);
    expect(at('result')).toEqual([75_000, { seat: 1, at: 75_000 }]);
    expect(at('forced')).toEqual([1_000, { seat: 1, at: 1_000 }]);
  });

  test.each([[60, 100], [1, 0], [600, 3_600]])('a room may choose %i + %i seconds', (action, reserve) => {
    const limit = { action, reserve };
    const clock = new DecisionClock(limit);
    clock.update(asked(1), 0);
    const freeUntil = 1_000 + action * 1_000;
    const deadline = freeUntil + reserve * 1_000;
    expect(clock.view(0)).toEqual({ freeUntil, deadline, reserve: reserve * 1_000 });
    expect(clock.first()).toEqual({ seat: 0, at: deadline + 2_000 });
    expect(left(freeUntil, limit)).toBe(reserve * 1_000);
    expect(left(deadline + 1_999, limit)).toBe(0);
    clock.update(asked(2), deadline);
    clock.newHand();
    expect(clock.view(0)!.reserve).toBe(reserve * 1_000);
  });

  test('each seat has its own reserve, which is full again in the next hand', () => {
    const clock = new DecisionClock();
    clock.update(asked(1, 0), 0);
    clock.update(asked(1, 1), 16_000);
    expect(clock.view(0)).toBeNull();
    expect(clock.view(1)!.reserve).toBe(20_000);
    clock.update(asked(2, 0), 16_000);
    expect(clock.view(0)!.reserve).toBe(10_000);
    clock.newHand();
    expect(clock.view(0)!.reserve).toBe(20_000);
  });

  test('news about other seats does not restart a running decision', () => {
    const clock = new DecisionClock();
    clock.update([{ id: 1, kind: 'choice' }, { id: 1, kind: 'choice' }, null, null], 0);
    clock.update([null, { id: 1, kind: 'choice' }, null, null], 4_000);
    expect(clock.view(1)!.deadline).toBe(26_000);
  });
});

describe('a turn that runs out', () => {
  test('discards the drawn tile two seconds after the deadline and not earlier', () => {
    const t = table();
    const before = everything(t);
    expect(t.view(0).clock!.deadline).toBe(26_000);
    expect(t.nextDeadline()).toBe(28_000);
    expect(t.expire(27_999)).toBe(false);
    expect(everything(t)).toBe(before);
    const tile = t.view(0).drawn;
    expect(t.expire(28_000)).toBe(true);
    expect(t.view(2).players[0]!.discards).toMatchObject([{ tile, drawn: true }]);
    expect(t.view(1).active).toBe(1);
  });

  test('an answer in the two seconds after the deadline counts like any other', () => {
    const t = table(undefined, '9m 9p 9s 9s');
    const other = t.view(0).hand[0]!;
    expect(t.play(0, decision(t, 0), { type: 'discard', tile: other }, 27_999)).toBe('applied');
    expect(t.view(1).players[0]!.discards).toMatchObject([{ tile: other, drawn: false }]);
    // The reserve is gone, but not more than that.
    t.play(1, decision(t, 1), drawn(t, 1), 27_999);
    t.play(2, decision(t, 2), drawn(t, 2), 27_999);
    t.play(3, decision(t, 3), drawn(t, 3), 27_999);
    expect(t.view(0).clock).toEqual({ freeUntil: 33_999, deadline: 33_999, reserve: 0 });
  });

  test('what the clock did is told to its own seat, for this decision only', () => {
    const t = table();
    const id = decision(t, 0);
    const tile = t.view(0).drawn!;
    expect(t.madeByClock(0, id)).toBeNull();
    t.expire(28_000);
    expect(t.madeByClock(0, id)).toEqual({ type: 'discard', tile });
    expect(t.madeByClock(0, id + 1)).toBeNull();
    for (const seat of [1, 2, 3] as const) expect(t.madeByClock(seat, id)).toBeNull();
    // A decision that the player answered in time is not one of them.
    const mine = decision(t, 1);
    t.play(1, mine, drawn(t, 1), 28_000);
    expect(t.madeByClock(1, mine)).toBeNull();
  });

  test('a late answer changes nothing, even if no timer has fired yet', () => {
    const t = table();
    const other = t.view(0).hand[0]!;
    const id = decision(t, 0);
    expect(t.play(0, id, { type: 'discard', tile: other }, 28_000)).toBe('stale');
    expect(t.view(0).players[0]!.discards).toHaveLength(1);
    expect(t.view(0).hand).toContain(other);
    const after = everything(t);
    expect(t.play(0, id, { type: 'discard', tile: other }, 28_001)).toBe('stale');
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
    t.expire(29_000);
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
    expect(win.view(0).clock).toMatchObject({ freeUntil: 6_000, deadline: 26_000 });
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
  t.expire(28_000);
  expect(t.view(1)).toMatchObject({ active: 1, drawn: expect.any(String) });
  // The whole reserve is used, so the new turn has only its free seconds.
  expect(t.view(1).clock).toEqual({ freeUntil: 34_000, deadline: 34_000, reserve: 0 });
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
  expect(t.view(0)).toMatchObject({ result: null, honba: 1, clock: { deadline: 121_000, reserve: 20_000 } });
});

test('an action that is not offered is refused without a reason', () => {
  const t = table();
  const before = everything(t);
  expect(t.play(0, decision(t, 0), { type: 'tsumo' }, 0)).toBe('illegal');
  expect(t.play(0, decision(t, 0), { type: 'ron' }, 0)).toBe('illegal');
  expect(everything(t)).toBe(before);
});
