/** Complete settlements through the engine: honba, riichi bets, chips paid during the hand, and special endings. */
import { describe, expect, test } from 'vitest';
import type { TileId } from '../../../src/engine/tiles';
import type { Discard, MatchState } from '../../../src/engine/types';
import type { Meld } from '../../../src/engine/scoring/types';
import { Game, JUNK, chips, type Deal } from '../../support/deal';

type Hands = Deal['hands'];
const result = (g: Game) => {
  const { reason, pointDeltas, chipDeltas, points, chipTotals } = g.state.result!;
  return { reason, pointDeltas, chipDeltas, points, chipTotals };
};
/** 9m is dora, and no winning hand here has one. */
const QUIET = { dora: '8m', ura: '8m' };

test('honba, a bet of an earlier hand and the own riichi bet, with ura and ippatsu chips', () => {
  // East: 234m 678m 234p 56s 88s. South wins nothing. 2 honba, and 1 bet left from before.
  const hands: Hands = ['24m3mr678m234p56s88s', JUNK[1], JUNK[2], JUNK[3]];
  const g = Game.deal({ hands, draws: '9m 9p 9p 9s 4s', dora: '1z', ura: '7s' }, (s) => {
    s.interrupted = true;
    s.honba = 2;
    s.bets = 1;
    s.points = [25_000, 25_000, 25_000, 24_000];
  });
  g.do(0, 'riichi', '9m', false).pass().discards(1, '9p9p9s').do(0, 'tsumo');
  // Riichi 1, Ippatsu 1, Tsumo 1, Pinfu 1, All Simples 1, red 1, two ura (88s) = 8 han, a baiman: 8,000 from each.
  // Honba: 2 x 500 from each. Bets: 2,000. Chips from each: ippatsu 1, red 1, ura 2.
  expect(result(g)).toEqual({
    reason: 'win',
    pointDeltas: [27_000 + 2_000, -9_000, -9_000, -9_000],
    chipDeltas: [12, -4, -4, -4],
    points: [53_000, 16_000, 16_000, 15_000],
    chipTotals: chips(12, -4, -4, -4),
  });
});

test('a win with a wild tile is settled once, and the result names the chosen face', () => {
  const hands: Hands = ['234m567m345s9p9p4z4z', JUNK[1], JUNK[2], JUNK[3]];
  const g = Game.deal({ hands, draws: '9m 1p 9s 9s 5zr', dora: '8p', ura: '3z' }, (s) => (s.interrupted = true));
  g.do(0, 'riichi', '9m', false).pass().discards(1, '1p9s9s').do(0, 'tsumo');
  const { wins } = g.state.result!;
  expect(wins).toHaveLength(1);
  // As 9p: three dora and two ura. As 4z: two dora and three ura. The same han, but a chip more.
  expect(wins[0]!.winningTile).toBe('5zr');
  expect(wins[0]!.result.wilds).toEqual([{ tile: '5zr', as: 30 }]);
  // Riichi 1, Ippatsu 1, Tsumo 1, red 1, dora 2, ura 3 = 9 han, a baiman: 8,000 from each. Chips 1 + 1 + 3 from each.
  // The own riichi bet of 1,000 comes back.
  expect(result(g)).toEqual({
    reason: 'win',
    pointDeltas: [25_000, -8_000, -8_000, -8_000],
    chipDeltas: [15, -5, -5, -5],
    points: [49_000, 17_000, 17_000, 17_000],
    chipTotals: chips(15, -5, -5, -5),
  });
  // Nothing but leaving the result is possible afterwards.
  expect(g.options(0)).toEqual([{ type: 'continue' }]);
});

test('going bust costs no extra chips', () => {
  const hands: Hands = ['234678m234p56s88s', '4s258m147p39s1235z', JUNK[2], JUNK[3]];
  const g = Game.deal({ hands, draws: '9m 9p', ...QUIET }, (s) => {
    s.interrupted = true;
    s.points = [40_000, 1_000, 29_000, 30_000];
  });
  g.discard(0, '9m').discard(1, '4s', true).do(0, 'ron');
  // Pinfu 1 and All Simples 1: 2 han 30 fu = 2,900.
  expect(result(g)).toMatchObject({ points: [42_900, -1_900, 29_000, 30_000], chipTotals: chips(0, 0, 0, 0) });
  expect(g.state.result!.last).toBe(true);
});

describe('All Stars look at the final hand', () => {
  test('a red five that was discarded before the win does not count', () => {
    // East has all three red fives and discards the red 5s to be ready for 3m, with an ordinary pair of 5s left.
    const hands: Hands = ['24m5mr67m5pr67p789s5s5s', '3m258m147p39s125z', JUNK[2], JUNK[3]];
    const g = Game.deal({ hands, draws: '5sr 9p', dora: '1z', ura: '1z' }, (s) => (s.interrupted = true));
    g.do(0, 'riichi', '5sr', false).pass().discard(1, '3m', true).do(0, 'ron');
    const { yaku, dora } = g.state.result!.wins[0]!.result;
    expect(yaku.map((y) => y.id).sort()).toEqual(['ippatsu', 'riichi']);
    expect(dora).toEqual([{ id: 'red', han: 2 }]);
    // Riichi 1, Ippatsu 1, red 2 = 4 han. 30 + closed wait 2 -> 40 fu, a mangan: 12,000. 3 chips.
    expect(result(g)).toMatchObject({ pointDeltas: [13_000, -12_000, 0, 0], chipDeltas: [3, -3, 0, 0] });
  });

  test('the same hand with the red five kept is All Stars', () => {
    const hands: Hands = ['24m5mr67m5pr67p789s5s5s', '3m258m147p39s125z', JUNK[2], JUNK[3]];
    const g = Game.deal({ hands, draws: '5sr 9p', dora: '1z', ura: '1z' }, (s) => (s.interrupted = true));
    g.do(0, 'riichi', '5s', false).pass().discard(1, '3m', true).do(0, 'ron');
    // All Stars 1 and one more red: 6 han, a haneman of 18,000. 4 chips.
    expect(result(g)).toMatchObject({ pointDeltas: [19_000, -18_000, 0, 0], chipDeltas: [4, -4, 0, 0] });
  });
});

describe('the Golden Pei', () => {
  /** Without the 4z and one more tile: 567m 789p 99s and a wait for 3s, with a gold 5m and a gold 7p. */
  const WEST = '5mg67m7pg89p24s99s';
  /** East discards a 4z and West calls it. `draws` starts with East's own draw. */
  const pon = (west: string, east: string, draws = '9m', change: (s: MatchState) => void = () => {}) => {
    const g = Game.deal({ hands: [east, JUNK[1], west, JUNK[3]], draws, ...QUIET }, change);
    return g.discard(0, east.startsWith('4zg') ? '4zg' : '4z', true).do(2, 'pon');
  };

  test('a pon, from the hand or from the river, takes one chip from the discarder', () => {
    expect(pon(`4zg4z1z${WEST}`, '4z147m369p258s123z').state.chips).toEqual(chips(-1, 0, 1, 0));
    expect(pon(`4z4z1z${WEST}`, '4zg147m369p258s123z').state.chips).toEqual(chips(-1, 0, 1, 0));
  });

  test('it is also a gold dora of the open hand, on top of what the pon paid', () => {
    // In the South-North round 4z is a round wind. North draws and discards the 3s.
    const g = pon(`4zg4z1z${WEST}`, '4z147m369p258s123z', '9m 3s', (s) => (s.round = 1));
    g.discard(2, '1z').discard(3, '3s', true).do(2, 'ron');
    // Round wind 1 and three gold tiles = 4 han. 20 + 4 + closed wait 2 = 26 -> 30 fu: 7,700 from North.
    // Chips: 3 from North for the win, and 1 from East for the pon.
    expect(result(g)).toEqual({
      reason: 'win',
      pointDeltas: [0, 0, 7_700, -7_700],
      chipDeltas: [-1, 0, 4, -3],
      points: [25_000, 25_000, 32_700, 17_300],
      chipTotals: chips(-1, 0, 4, -3),
    });
  });

  test('a called, an added and a closed kan each pay one chip by everybody', () => {
    const called = Game.deal({ hands: ['4z147m369p258s123z', JUNK[1], `4zg4z4z${WEST}`, JUNK[3]], draws: '9m', ...QUIET });
    expect(called.discard(0, '4z', true).do(2, 'kan').state.chips).toEqual(chips(-1, -1, 3, -1));

    const closed = Game.deal({ hands: [`4zg4z4z4z${WEST.slice(0, -3)}`, JUNK[1], JUNK[2], '147m369p28s23567z'], draws: '9s9s', ...QUIET });
    expect(closed.do(0, 'ankan', '4444z').state.chips).toEqual(chips(3, -1, -1, -1));

    // The pon with the Golden Pei paid one chip already. Adding the fourth 4z pays again: -1 - 1 for East.
    const added = pon(`4zg4z1z${WEST}`, '4z147m369p258s123z', '9m 8s 8s 1p 4z').discard(2, '1z');
    added.drift((s) => s.step.type === 'turn' && s.step.seat === 2);
    expect(added.do(2, 'kakan').state.chips).toEqual(chips(-2, -1, 4, -1));
  });
});

describe('liability with honba', () => {
  const pon = (tiles: TileId[], from: 0 | 2 | 3): Meld => ({ type: 'pon', tiles, called: tiles[0]!, from });
  /** South has called all dragons, the last one from East, and waits for 1m and 4m. */
  const deal = (draws: string) =>
    Game.deal({ hands: ['9m147m369p25s123z', JUNK[1], '4m369m28p147s1236z', JUNK[3]], draws, ...QUIET }, (s) => {
      s.interrupted = true;
      s.honba = 2;
      s.seats[1]!.concealed = ['2mb', '3mb', '9pb', '9pc'];
      s.seats[1]!.melds = [pon(['5za', '5zb', '5zc'], 2), pon(['6za', '6zb', '6zc'], 3), pon(['7za', '7zb', '7zc'], 0)];
    });

  test('on a Tsumo the liable player also pays all the honba', () => {
    const g = deal('9s 4m').discard(0, '9s').do(1, 'tsumo');
    // 32,000 and 2 x 1,500, and 15 chips.
    expect(result(g)).toMatchObject({ pointDeltas: [-35_000, 35_000, 0, 0], chipDeltas: [-15, 15, 0, 0] });
  });

  test('on a Ron the discarder alone pays the honba', () => {
    const g = deal('9s 9s').discard(0, '9s').discard(1, '9s').do(2, 'discard', '4m').do(1, 'ron');
    expect(result(g)).toMatchObject({ pointDeltas: [-16_000, 35_000, -19_000, 0], chipDeltas: [-5, 10, -5, 0] });
  });
});

describe('Maneman with calls in between', () => {
  const river = (text: string, called: number[]): Discard[] =>
    text.split(' ').map((tile, i) => ({ tile: tile as TileId, drawn: false, riichi: false, calledBy: called.includes(i) ? 3 : null }));
  const FIRST = ['1ma 9ma 5sr 2za 7pg 3pa', '1mb 9mb 5sa 2zb 7pa 3pr'] as const;
  const SECOND = ['8sa 4za 6ma 2pa 5zr 9sa', '8sb 4zb 6mb 2pb 5za'] as const;
  /** South has made all but the last discard of its row or rows. Both hands are open, and discards were called away. */
  const table = (rows: 1 | 2, change: (s: MatchState) => void = () => {}) => {
    const g = Game.deal({ hands: [JUNK[0], '3p258m147p69s1235z', JUNK[2], JUNK[3]], draws: '8p 9s', ...QUIET }, (s) => {
      const two = rows === 2;
      s.interrupted = true;
      s.honba = 1;
      s.bets = 1;
      s.points[3] = 24_000;
      s.seats[2]!.discards = river(two ? `${FIRST[0]} ${SECOND[0]}` : FIRST[0], [1, 4]);
      s.seats[1]!.discards = river(two ? `${FIRST[1]} ${SECOND[1]}` : FIRST[1].slice(0, -4), [0, 3]);
      s.seats[1]!.melds = [{ type: 'pon', tiles: ['8ma', '8mb', '8mc'], called: '8ma', from: 0 }];
      s.seats[1]!.concealed = s.seats[1]!.concealed.slice(0, 10);
      change(s);
    });
    return g.discard(0, '8p');
  };

  test('one row is a mangan from the copied player, with honba and bets but without chips', () => {
    const g = table(1);
    // The sixth discard of West was a 3p. The physical copies differ, and red or gold plays no part.
    g.discard(1, '3p', true).do(1, 'maneman').pass();
    // 8,000 and 1,500 from West, and the bet of 1,000.
    expect(result(g)).toEqual({
      reason: 'maneman',
      pointDeltas: [0, 10_500, -9_500, 0],
      chipDeltas: [0, 0, 0, 0],
      points: [25_000, 35_500, 15_500, 24_000],
      chipTotals: chips(0, 0, 0, 0),
    });
  });

  test('two rows are a yakuman without the yakuman chips', () => {
    const g = table(2).discard(1, '9s', true).do(1, 'maneman').pass();
    // 32,000 and 1,500 from West, and the bet.
    expect(result(g)).toEqual({
      reason: 'maneman',
      pointDeltas: [0, 34_500, -33_500, 0],
      chipDeltas: [0, 0, 0, 0],
      points: [25_000, 59_500, -8_500, 24_000],
      chipTotals: chips(0, 0, 0, 0),
    });
  });

  test('a wrong sixth or twelfth tile is nothing', () => {
    expect(table(1).discard(1, '9s', true).options(1, 'maneman')).toEqual([]);
    expect(table(2).discard(1, '3p', true).options(1, 'maneman')).toEqual([]);
  });
});

test('Nagashi Mangan after own calls: a Tsumo mangan for the dealer, without chips', () => {
  const g = Game.deal({ hands: JUNK as unknown as Hands, draws: '9p', ...QUIET }, (s) => {
    const own: TileId[] = ['1ma', '7zr', '4zg'];
    s.seats[0]!.discards = own.map((tile) => ({ tile, drawn: false, riichi: false, calledBy: null }));
    s.seats[0]!.melds = [{ type: 'pon', tiles: ['2ma', '2mb', '2mc'], called: '2ma', from: 3 }];
    s.seats[0]!.concealed = s.seats[0]!.concealed.slice(0, 10);
    s.interrupted = true;
  });
  g.emptyWall().discard(0, '9p');
  expect(result(g)).toEqual({
    reason: 'nagashi-mangan',
    pointDeltas: [12_000, -4_000, -4_000, -4_000],
    chipDeltas: [0, 0, 0, 0],
    points: [37_000, 21_000, 21_000, 21_000],
    chipTotals: chips(0, 0, 0, 0),
  });
});
