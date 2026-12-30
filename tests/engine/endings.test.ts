/** How hands and matches end. Expected amounts are worked out by hand in the comments. */
import { describe, expect, test } from 'vitest';
import { IllegalAction, applyAction, createMatch, finalResult } from '../../src/engine/match';
import { EAST, WEST, kindOf, type TileId } from '../../src/engine/tiles';
import type { Discard, MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { SEATS, type Seat } from '../../src/shared/seats';
import { Game, JUNK, chips, type Deal } from '../support/deal';

type Hands = Deal['hands'];
const QUIET = [...JUNK] as Hands;
const discards = (...tiles: TileId[]): Discard[] =>
  tiles.map((tile) => ({ tile, drawn: false, riichi: false, calledBy: null }));
const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);

/** South and West both wait for 4s 7s, and the hand is all simples. */
const TWO_READY: Hands = ['4s147m369p28s1235z', '234678m234p56s88s', '345m567m345p5s6s22s', '19m169p19s123467z'];
const TSUMO: Hands = ['234678m234p56s88s', '258m147p369s1235z', '369m28p147s12367z', '19m369p28s123567z'];

describe('wins', () => {
  test('several winners are all paid, each with the honba; the first after the discarder takes the bets', () => {
    const g = Game.deal({ hands: TWO_READY, draws: '9p' }, (s) => {
      s.honba = 2;
      s.bets = 1;
      s.points = [24_000, 25_000, 25_000, 25_000];
    });
    g.discard(0, '4s', true).do(1, 'ron');
    // The second winner is still being asked, and the first answer is not public.
    expect(g.state.result).toBeNull();
    g.do(2, 'ron');
    const { wins, pointDeltas, honba, bets } = g.state.result!;
    expect(wins.map((w) => [w.seat, w.from])).toEqual([[1, 0], [2, 0]]);
    expect([honba, bets]).toEqual([2, 1]);
    const value = (seat: number) => wins.find((w) => w.seat === seat)!.result.pointDeltas[seat]!;
    // 2 honba of 1,500 for each winner. The 1,000 on the table goes to South, who is next after East.
    expect(pointDeltas).toEqual([-value(1) - value(2) - 6_000, value(1) + 3_000 + 1_000, value(2) + 3_000, 0]);
    expect(sum(g.state.points)).toBe(100_000);
    expect(g.state.bets).toBe(0);
  });

  test('three winners on one discard are all paid, and the hand is not aborted', () => {
    // South, West and North wait for 4s 7s.
    const hands: Hands = ['4s147m369p28s1235z', '234678m234p56s88s', '345m567m345p5s6s22s', '123m678p123s5sr6s11p'];
    const g = Game.deal({ hands, draws: '9p' }).discard(0, '4s', true).do(3, 'ron').do(1, 'ron');
    expect(g.state.result).toBeNull();
    const { reason, wins, pointDeltas } = g.do(2, 'ron').state.result!;
    expect([reason, ...wins.map((w) => w.seat)]).toEqual(['win', 1, 2, 3]);
    const value = (seat: number) => wins.find((w) => w.seat === seat)!.result.pointDeltas[seat]!;
    for (const seat of [1, 2, 3]) expect(value(seat)).toBeGreaterThan(0);
    expect(pointDeltas).toEqual([-value(1) - value(2) - value(3), value(1), value(2), value(3)]);
  });

  test('with several winners, each gets their own riichi bet back', () => {
    const g = Game.deal({ hands: TWO_READY, draws: '9p' }, (s) => {
      // West is in riichi with a bet of this hand. Another bet was left from before.
      s.seats[2]!.riichi = { open: false, double: false, established: true, paid: true, waits: [21, 24], shown: null };
      s.bets = 2;
      s.points = [25_000, 25_000, 24_000, 24_000];
    });
    g.discard(0, '4s', true).do(1, 'ron').do(2, 'ron');
    const { wins, pointDeltas } = g.state.result!;
    const value = (seat: number) => wins.find((w) => w.seat === seat)!.result.pointDeltas[seat]!;
    expect(pointDeltas[1]).toBe(value(1) + 1_000);
    expect(pointDeltas[2]).toBe(value(2) + 1_000);
  });

  test('on a Tsumo each player pays 500 per honba, and the dealer stays', () => {
    const g = Game.deal({ hands: TSUMO, draws: '4s' }, (s) => {
      s.honba = 3;
      s.interrupted = true;
    });
    g.do(0, 'tsumo');
    const { wins, pointDeltas } = g.state.result!;
    const value = wins[0]!.result.pointDeltas;
    expect(pointDeltas).toEqual([value[0]! + 4_500, value[1]! - 1_500, value[2]! - 1_500, value[3]! - 1_500]);
    expect(g.next().state).toMatchObject({ dealer: 0, honba: 4, round: 0, deal: 1 });
  });

  test('when only others win, the deal moves on and the honba are cleared', () => {
    const g = Game.deal({ hands: TWO_READY, draws: '9p' }, (s) => (s.honba = 2));
    g.discard(0, '4s', true).do(1, 'ron').do(2, 'pass');
    expect(g.state.result!.wins).toHaveLength(1);
    expect(g.next().state).toMatchObject({ dealer: 1, honba: 0 });
  });

  test('the same dealt match always plays the same', () => {
    const run = () => Game.deal({ hands: TSUMO, draws: '4s' }).do(0, 'tsumo').next().state;
    expect(run()).toEqual(run());
  });
});

describe('an exhaustive draw', () => {
  const READY = ['234678m234p56s88s', '345m567m345p56s22s', '789m789p13s11133z', '123m789s13p99s666z'];
  /** The last discard is made by East and wins for nobody. */
  const end = (ready: Seat[]) => {
    const hands = READY.map((hand, seat) => (ready.includes(seat as Seat) ? hand : '')) as Hands;
    // A simple tile, or a single discard would already be a Nagashi Mangan.
    const g = Game.deal({ hands, draws: '8m' });
    for (const seat of SEATS) if (!ready.includes(seat)) g.state.seats[seat]!.concealed = [];
    return g.emptyWall().discard(0, g.state.seats[0]!.drawn!).state;
  };

  test.each([
    [[], [0, 0, 0, 0]],
    [[2], [-1_000, -1_000, 3_000, -1_000]],
    [[0, 3], [1_500, -1_500, -1_500, 1_500]],
    [[0, 1, 2], [1_000, 1_000, 1_000, -3_000]],
    [[0, 1, 2, 3], [0, 0, 0, 0]],
  ] as [Seat[], number[]][])('tenpai %j is paid %j', (ready, deltas) => {
    const { result } = end(ready);
    expect(result).toMatchObject({ reason: 'exhaustive', pointDeltas: deltas });
    expect(result!.shown.map((s) => s.seat)).toEqual(ready);
  });

  test('the dealer stays when tenpai; the honba rise either way, and the bets stay', () => {
    const stays = end([0]);
    expect(stays.next).toEqual({ round: 0, dealer: 0, honba: 1 });
    expect(end([1]).next).toEqual({ round: 0, dealer: 1, honba: 1 });
  });
});

describe('several hands without a winner', () => {
  const [EAST, SOUTH] = ['234678m234p56s88s', '234678m345p56s22s'];
  /** The next hand with chosen tiles. East has to be the dealer still. */
  const again = (g: Game, hands: Hands, draws: string) => {
    const { round, dealer, honba, bets, points, chips: stacks, deal } = g.next().state;
    expect(dealer).toBe(0);
    g.state = { ...Game.deal({ hands, draws, dora: '1z' }).state, round, dealer, honba, bets, points, chips: stacks, deal };
    return g;
  };

  test('whoever wins at last gets 1,500 for each honba and all riichi sticks, also those of earlier hands', () => {
    // Two riichi and a draw. Both wait for 4s 7s, and nobody discards one.
    const g = Game.deal({ hands: [EAST, SOUTH, JUNK[2], JUNK[3]], draws: '8p 8p 6p', dora: '1z' });
    g.do(0, 'riichi', '8p', false).pass().do(1, 'riichi', '8p', false).pass().emptyWall().discard(2, '6p', true).pass();
    // Each of the two paid 1,000 and gets 1,500 from the others.
    expect(g.state).toMatchObject({ bets: 2, points: [25_500, 25_500, 23_500, 23_500], result: { reason: 'exhaustive' } });

    // One more riichi, by North, and another draw. East is tenpai as well and stays.
    again(g, [EAST, JUNK[1], JUNK[2], SOUTH], '8p 8p 6p 6p 8s');
    expect(g.state).toMatchObject({ honba: 1, bets: 2 });
    g.discards(0, '8p8p6p').do(3, 'riichi', '6p', false).pass().emptyWall().discard(0, '8s');
    expect(g.state).toMatchObject({ bets: 3, points: [27_000, 24_000, 22_000, 24_000], result: { reason: 'exhaustive' } });

    // East deals in to West, who never declared a riichi: Pinfu 1 and All Simples 1 = 2 han 30 fu = 2,000.
    again(g, ['4s147m369p28s1235z', JUNK[1], SOUTH, JUNK[3]], '9p');
    expect(g.state).toMatchObject({ honba: 2, bets: 3 });
    g.discard(0, '4s', true).do(2, 'ron');
    expect(g.state.result).toMatchObject({
      honba: 2,
      bets: 3,
      pointLines: [
        { id: 'hand', deltas: [-2_000, 0, 2_000, 0] },
        { id: 'honba', deltas: [-3_000, 0, 3_000, 0] },
        { id: 'riichi', deltas: [0, 0, 3_000, 0] },
      ],
      pointDeltas: [-5_000, 0, 8_000, 0],
      points: [22_000, 24_000, 30_000, 24_000],
    });
    // Both start again from nothing.
    expect(g.next().state).toMatchObject({ dealer: 1, honba: 0, bets: 0 });
  });
});

describe('Nagashi Mangan', () => {
  const start = (change: (state: MatchState) => void = () => {}) => {
    const g = Game.deal({ hands: QUIET, draws: '9p' }, (s) => {
      s.seats[1]!.discards = discards('1zb', '7zr', '1sa');
      s.seats[0]!.discards = discards('2mb');
      s.seats[2]!.discards = discards('3mr');
      s.seats[3]!.discards = discards('4sa');
      change(s);
    });
    return g.emptyWall().discard(0, '9p').state;
  };

  test('pays like a mangan Tsumo, honba and bets included, and without chips', () => {
    const state = start((s) => {
      s.honba = 1;
      s.bets = 2;
      s.points = [23_000, 25_000, 25_000, 25_000];
    });
    // South is no dealer: 4,000 from East, 2,000 from the others, 500 each for one honba, and 2,000 of bets.
    expect(state.result).toMatchObject({
      reason: 'nagashi-mangan',
      special: [{ seat: 1, from: null, limit: 'mangan' }],
      pointDeltas: [-4_500, 4_000 + 2_000 + 2_000 + 1_500 + 2_000, -2_500, -2_500],
      chipDeltas: [0, 0, 0, 0],
    });
    expect(state.next).toEqual({ round: 0, dealer: 1, honba: 0 });
  });

  test('the own hand may be open, but no discard may have been called', () => {
    const pon = { type: 'pon', tiles: ['2za', '2zb', '2zc'], called: '2za', from: 0 } as const;
    expect(start((s) => s.seats[1]!.melds.push({ ...pon, tiles: [...pon.tiles] })).result!.reason).toBe('nagashi-mangan');
    expect(start((s) => (s.seats[1]!.discards[1]!.calledBy = 3)).result!.reason).toBe('exhaustive');
  });

  test('one simple tile is enough to miss it', () => {
    expect(start((s) => (s.seats[1]!.discards[2] = discards('2sa')[0]!)).result!.reason).toBe('exhaustive');
  });
});

describe('Maneman', () => {
  /** South can copy up to twelve discards of East. The others discard what they draw. */
  const COPY: Hands = ['147m369p258s1234z', '147m369p258s1235z', '', ''];
  const ORDER = ['1m', '4m', '7m', '3p', '6p', '9p', '2s', '5s', '8s', '1z', '2z', '3z'];
  const copy = (turns: number, g = Game.deal({ hands: COPY })) => {
    for (const [i, tile] of ORDER.slice(0, turns).entries()) {
      g.drift((s) => s.step.type !== 'turn' || s.step.seat === 0).discard(0, tile);
      g.discard(1, tile, i === turns - 1);
    }
    return g;
  };

  test('after six equal discards the copied player pays a mangan', () => {
    const g = copy(6);
    expect(g.options(1).map((a) => a.type)).toEqual(['maneman', 'pass']);
    g.do(1, 'maneman').pass();
    // A mangan by a non-dealer from one payer is 8,000.
    expect(g.state.result).toMatchObject({
      reason: 'maneman',
      special: [{ seat: 1, from: 0, limit: 'mangan' }],
      pointDeltas: [-8_000, 8_000, 0, 0],
      chipDeltas: [0, 0, 0, 0],
    });
  });

  test('passing goes on towards twelve, which pay a yakuman without chips', () => {
    expect(copy(7).options(1, 'maneman')).toEqual([]);
    const g = copy(12).do(1, 'maneman').pass();
    expect(g.state.result).toMatchObject({ pointDeltas: [-32_000, 32_000, 0, 0], chipDeltas: [0, 0, 0, 0] });
  });

  const table = (rows: string[][], change: (s: MatchState) => void = () => {}) => {
    const g = Game.deal({ hands: ['5p147m39p258s1234z', JUNK[1], '369m28p147s12367z', JUNK[3]], draws: '9p' });
    rows.forEach((row, seat) => (g.state.seats[seat]!.discards = discards(...(row as TileId[]))));
    change(g.state);
    return g;
  };
  // Physical copies differ. The Prismatic 5p is a 5p, and the Aka Chun is a Chun.
  const theirs = ['1mb', '7zr', '9sb', '3sr', '4zg', '5px'];
  const mine = ['1mc', '7zb', '9sc', '3sa', '4zc'];

  test('any player can be copied, copies are compared by face, and called discards still count', () => {
    const g = table([mine, [], theirs, []], (s) => {
      s.seats[2]!.discards[1]!.calledBy = 0;
      s.seats[0]!.discards[2]!.calledBy = 3;
    });
    // The dealer copies West: 12,000 from West alone.
    g.discard(0, '5p', true).do(0, 'maneman').pass();
    expect(g.state.result).toMatchObject({ reason: 'maneman', pointDeltas: [12_000, 0, -12_000, 0] });
    expect(g.state.next).toEqual({ round: 0, dealer: 0, honba: 1 });
  });

  test('the order matters, and so does every single tile', () => {
    const swapped = [theirs[1]!, theirs[0]!, ...theirs.slice(2)];
    expect(table([mine, [], swapped, []]).discard(0, '5p', true).options(0)).toEqual([]);
    expect(table([mine, [], theirs, []]).discard(0, '9p', true).options(0)).toEqual([]);
    expect(table([mine, [], theirs.slice(0, 5), []]).discard(0, '5p', true).options(0)).toEqual([]);
  });

  test('a Ron on the same discard goes first', () => {
    const g = table([mine, [], theirs, []], (s) => {
      s.seats[3]!.concealed = ['2ma', '3ma', '4ma', '6ma', '7mb', '8ma', '2sb', '3sb', '4sb', '6pc', '7pb', '8pb', '8pc'];
    });
    g.discard(0, '5p', true);
    expect(g.options(3, 'ron')).toHaveLength(1);
    g.do(0, 'maneman');
    expect(g.state.result).toBeNull();
    expect(g.do(3, 'ron').state.result!.reason).toBe('win');
  });
});

describe('aborted hands', () => {
  test('four equal winds in the first go-around: the dealer stays, a honba is added, bets stay', () => {
    const hands: Hands = ['4z147m369p258s123z', '4z258m147p369s123z', '4z369m28p147s1267z', '4zg147m369p28s2356z'];
    const g = Game.deal({ hands, draws: '9p 9p 8s 8s' }, (s) => {
      s.bets = 1;
      s.points[0] = 24_000;
    });
    g.discards(0, '4z4z4z4zg');
    expect(g.state.result).toMatchObject({ reason: 'four-winds', pointDeltas: [0, 0, 0, 0], bets: 1 });
    expect(g.next().state).toMatchObject({ dealer: 0, honba: 1, bets: 1 });
  });

  test('a call in between, or a different wind, does not abort', () => {
    const hands: Hands = ['4z147m369p258s123z', '4z258m147p369s123z', '4z369m28p147s1267z', '3z147m369p28s2356z'];
    const g = Game.deal({ hands, draws: '9p 9p 8s 8s' }).discards(0, '4z4z4z3z');
    expect(g.state.step.type).toBe('turn');
  });

  test('nine kinds of terminals and honors, with the Aka Chun as a Chun', () => {
    const nine: Hands = ['19m19p19s12z7zr2345m', '258m147p369s1235z', JUNK[2], JUNK[3]];
    const g = Game.deal({ hands: nine, draws: '8p' });
    expect(g.options(0, 'nine-terminals')).toHaveLength(1);
    g.do(0, 'nine-terminals');
    expect(g.state.result).toMatchObject({ reason: 'nine-terminals', pointDeltas: [0, 0, 0, 0] });
    expect(g.state.result!.shown[0]!.tiles).toHaveLength(14);
    expect(g.next().state).toMatchObject({ dealer: 0, honba: 1 });

    const eight = Game.deal({ hands: ['19m19p19s12z23457m', JUNK[1], JUNK[2], JUNK[3]], draws: '8p' });
    expect(eight.options(0, 'nine-terminals')).toEqual([]);
  });

  test('nine kinds only count on the first, uninterrupted draw', () => {
    const hands: Hands = [JUNK[0], '19m19p19s123z2345m', JUNK[2], JUNK[3]];
    const g = Game.deal({ hands, draws: '9p 8p' }).discard(0, '9p');
    expect(g.options(1, 'nine-terminals')).toHaveLength(1);
    const broken = Game.deal({ hands, draws: '9p 8p' }, (s) => (s.interrupted = true)).discard(0, '9p');
    expect(broken.options(1, 'nine-terminals')).toEqual([]);
  });
});

describe('the match', () => {
  /** The hand ends in a draw with nobody tenpai, or in a Tsumo by East. */
  const finish = (change: (state: MatchState) => void, dealerWins = false) => {
    const g = Game.deal({ hands: TSUMO, draws: dealerWins ? '4s' : '8m' }, change);
    if (dealerWins) return g.do(0, 'tsumo').state;
    for (const seat of SEATS) g.state.seats[seat]!.concealed = [];
    return g.emptyWall().discard(0, g.state.seats[0]!.drawn!).state;
  };

  test('the first round is East-West, the second South-North', () => {
    expect(finish((s) => (s.dealer = 3)).next).toEqual({ round: 1, dealer: 0, honba: 1 });
    // Points decide nothing before the last hand.
    expect(finish((s) => Object.assign(s, { dealer: 2, round: 1, points: [50_000, 20_000, 20_000, 10_000] })).next).toEqual({ round: 1, dealer: 3, honba: 1 });
  });

  describe('after the last hand', () => {
    const at = (round: number, dealer: number, points: number[], extraRound = true) =>
      finish((s) => Object.assign(s, { round, dealer, points, extraRound }));
    const LOW = [29_900, 25_100, 25_000, 20_000];
    const REACHED = [30_000, 25_000, 25_000, 20_000];

    test('an extra East-West round follows if nobody has 30,000', () => {
      expect(at(1, 3, LOW)).toMatchObject({ next: { round: 2, dealer: 0, honba: 1 }, result: { last: false } });
      expect(at(1, 3, REACHED)).toMatchObject({ next: null, result: { last: true } });
      const { state } = Game.deal({ hands: TSUMO, draws: '8m' }, (s) => (s.round = 2));
      expect(viewFor(state, 0).roundWinds).toEqual([EAST, WEST]);
    });

    test('the extra round ends as soon as somebody has 30,000, and at the latest with its last dealer', () => {
      expect(at(2, 0, LOW).next).toEqual({ round: 2, dealer: 1, honba: 1 });
      expect(at(2, 0, REACHED).next).toBeNull();
      expect(at(2, 3, LOW).next).toBeNull();
    });

    test('there is none if the host has switched it off', () => {
      expect(at(1, 3, LOW, false)).toMatchObject({ next: null, result: { last: true } });
      expect(createMatch({ seed: 'x' }).extraRound).toBe(true);
      expect(createMatch({ seed: 'x', extraRound: false }).extraRound).toBe(false);
    });
  });

  test('a player without points ends the match, at zero and below', () => {
    const points = (south: number) => (s: MatchState) => (s.points = [50_000 - south, south, 25_000, 25_000]);
    expect(finish(points(100)).result!.last).toBe(false);
    expect(finish(points(0)).result!.last).toBe(true);
    const below = finish(points(100), true);
    expect(below.points[1]).toBeLessThan(0);
    expect(below.result!.last).toBe(true);
  });

  test('a player without chips ends the match, at zero and below, also if nobody wins', () => {
    const chips = (south: number) => (s: MatchState) => (s.chips = [40 - south, south, 20, 20]);
    expect(finish(chips(1))).toMatchObject({ next: { round: 0, dealer: 1 }, result: { last: false } });
    for (const south of [0, -1]) expect(finish(chips(south))).toMatchObject({ next: null, result: { last: true, chipTotals: [40 - south, south, 20, 20] } });
  });

  test('chips that are lost in the middle of a hand end the match only after it', () => {
    // The Golden Pei takes the last chip of the player who feeds the pon.
    const g = Game.deal({ hands: ['4zg147m369p258s123z', JUNK[1], '44z369m28p147s123z', JUNK[3]], draws: '9p' }, (s) => (s.chips = [1, 39, 20, 20]));
    g.discard(0, '4zg', true).do(2, 'pon');
    expect(g.state).toMatchObject({ chips: [0, 39, 21, 20], result: null });
    expect(g.emptyWall().discard(2, '3m').state).toMatchObject({ next: null, result: { reason: 'exhaustive', last: true } });
  });

  test('from the last hand on, a dealer who wins plays on, also with 30,000 and alone in first', () => {
    const last = (points: number[], round = 1) => {
      const hands: Hands = [JUNK[0], '258m147p369s1235z', '369m28p17s123677z', '234678m234p56s88s'];
      const g = Game.deal({ hands, draws: '4z 9p 9p 4s' }, (s) => {
        Object.assign(s, { dealer: 3, round, points });
        s.interrupted = true;
      });
      return g.discards(0, '4z9p9p').do(3, 'tsumo').state;
    };
    expect(last([45_000, 25_000, 20_000, 10_000]).next).toMatchObject({ dealer: 3, round: 1, honba: 1 });
    expect(last([25_000, 25_000, 20_000, 30_000]).next).toMatchObject({ dealer: 3, round: 1, honba: 1 });
    expect(last([25_000, 25_000, 20_000, 30_000], 2).next).toMatchObject({ dealer: 3, round: 2, honba: 1 });
    // Until somebody has nothing left.
    expect(last([44_500, 500, 25_000, 30_000])).toMatchObject({ next: null, result: { last: true } });
  });

  test('everybody has to leave the result before the next hand, and nobody twice', () => {
    const g = Game.deal({ hands: TSUMO, draws: '4s' }).do(0, 'tsumo');
    g.do(2, 'continue');
    expect(() => applyAction(g.state, 2, { type: 'continue' })).toThrow(IllegalAction);
    g.do(0, 'continue').do(1, 'continue');
    expect(g.state.deal).toBe(0);
    g.do(3, 'continue');
    expect(g.state.deal).toBe(1);
    expect(g.state.seats.every((hand) => hand.discards.length === 0)).toBe(true);
    expect(kindOf(g.state.seats[0]!.drawn!)).toBeGreaterThanOrEqual(0);
  });
});

describe('the final conversion', () => {
  /** `won` is what each player won or lost since the start with 20 chips. */
  const totals = (points: number[], won: number[], bets = 0) => {
    const { standings } = finalResult({ points, chips: chips(...won), bets });
    expect(sum(standings.map((s) => s.total))).toBe(0);
    return standings.map((s) => [s.seat, s.place, s.total]);
  };

  test('uma 30/10, oka 20,000 for first, and 2,000 per chip', () => {
    // 41,200 - 30,000 + 30,000 + 20,000 - 2 chips of 2,000 = 57,200
    // 28,800 - 30,000 + 10,000 + 5 chips = 18,800
    // 18,000 - 30,000 - 10,000 = -22,000
    // 12,000 - 30,000 - 30,000 - 3 chips = -54,000
    expect(totals([18_000, 41_200, 12_000, 28_800], [0, -2, -3, 5])).toEqual([
      ...[[1, 1, 57_200], [3, 2, 18_800], [0, 3, -22_000], [2, 4, -54_000]],
    ]);
  });

  test('everybody starts with 20 chips, which are worth nothing by themselves, and a stack below zero is paid in full', () => {
    expect(Game.deal({ hands: [...JUNK] as Deal['hands'] }).state.chips).toEqual([20, 20, 20, 20]);
    const { standings } = finalResult({ points: [25_000, 25_000, 25_000, 25_000], chips: [20, 45, -5, 20], bets: 0 });
    expect(standings.map((s) => [s.seat, s.chips, s.chipPoints])).toEqual([[0, 20, 0], [1, 45, 50_000], [2, -5, -50_000], [3, 20, 0]]);
  });

  test('bets left on the table go to first place', () => {
    // 38,000 - 30,000 + 50,000 + 2,000 = 60,000
    expect(totals([38_000, 25_000, 20_000, 15_000], [0, 0, 0, 0], 2)[0]).toEqual([0, 1, 60_000]);
  });

  test('tied players share the place and its bonuses', () => {
    // First and second share 50,000 + 10,000: 35,000 - 30,000 + 30,000 = 35,000 each.
    expect(totals([35_000, 20_000, 35_000, 10_000], [0, 0, 0, 0])).toEqual([
      ...[[0, 1, 35_000], [2, 1, 35_000], [1, 3, -20_000], [3, 4, -50_000]],
    ]);
    // Second to fourth share 10,000 - 10,000 - 30,000 = -30,000: 20,000 - 30,000 - 10,000 = -20,000 each.
    expect(totals([40_000, 20_000, 20_000, 20_000], [0, 0, 0, 0]).map((t) => t[1])).toEqual([1, 2, 2, 2]);
  });
});
