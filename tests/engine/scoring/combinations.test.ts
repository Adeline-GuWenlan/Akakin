/** Rules that meet in one settlement. Each balance is worked out by hand from the rules in the comment above it. */
import { describe, expect, test } from 'vitest';
import type { MatchState } from '../../../src/engine/types';
import { Game, JUNK, type Deal } from '../../support/deal';
import { settle, wildsIn, type Win } from '../../support/fixture';

const balance = (g: Game) => {
  const { pointDeltas, chipDeltas } = g.state.result!;
  return { pointDeltas, chipDeltas };
};

describe('wild tiles together with other special rules', () => {
  test('a Golden Hatsu completes an open hand with the three gold sevens', () => {
    const win: Win = { hand: '345s6p7pg8p6s7sg22p', melds: ['chi 6m7mg8m'], tile: '6zg' };
    // 5s or 8s. As 8s: All Simples 1, Mixed Triple Sequence 678 open 1, All Stars 1, and four gold tiles = 7 han.
    // As 5s one han less, but a haneman as well: the payment and the chips are equal, so more han decides.
    // Haneman by Tsumo for South: 6,000 from the dealer and 3,000 from each other. Four chips from each.
    expect(settle(win)).toMatchObject({ han: 7, limit: 'haneman', points: [-6_000, 12_000, -3_000, -3_000], chips: [-4, 12, -4, -4] });
    expect(wildsIn(win)).toEqual(['6zg=8s']);
  });

  test('Seven Pairs with four 5p, one of them an Aka Chun', () => {
    // 5pr 5pg 5px and the Aka Chun as 5p are two pairs. Riichi 1, Seven Pairs 2, All Simples 1, red 2 (5pr, Aka Chun),
    // Prismatic 1 = 7 han, a haneman: 12,000 from East. The gold 5p counts for nothing. Three chips.
    expect(settle({ hand: '5pr5pg5px7zr22m44m66s88s3p', tile: '3p', from: 0, riichi: 'riichi' })).toMatchObject({
      yaku: ['all-simples 1', 'riichi 1', 'seven-pairs 2'],
      dora: ['prismatic 1', 'red 2'],
      points: [-12_000, 12_000, 0, 0],
      chips: [-3, 3, 0, 0],
    });
  });

  test('after riichi, a closed kan of winds and Shiro Pocchi as the replacement tile', () => {
    // East: 111z 234m 567p 34s 88s waits for 2s and 5s. The fourth 1z comes in the next turn.
    const hands: Deal['hands'] = ['111z234m567p34s88s', '258m147p369s2355z', '369m28p147s2366z7z', '147m39p258s23467z'];
    const g = Game.deal({ hands, draws: '9m 9p 9p 9p 1z', replacements: '5zr', dora: '8m 8m', ura: '8m 9s' }, (s) => (s.interrupted = true));
    g.do(0, 'riichi', '9m', false).pass().discards(1, '9p9p9p').do(0, 'ankan').pass().do(0, 'tsumo');
    // Riichi 1, Tsumo 1, After a Kan 1, seat wind 1, round wind 1, red 1 = 6 han. The kan ended Ippatsu. A haneman for
    // the dealer: 6,000 from each, and the own bet comes back. One chip from each for Shiro Pocchi.
    expect(balance(g)).toEqual({ pointDeltas: [19_000, -6_000, -6_000, -6_000], chipDeltas: [3, -1, -1, -1] });
  });
});

describe('the Prismatic 5p', () => {
  test('is the only yaku of an open hand with dora and gold', () => {
    // Prismatic 1, gold 1 (5sg), two dora (9p) = 4 han. No fu but the open 2 -> 30 fu: 7,700. One chip for the gold 5s.
    expect(settle({ hand: '4p5px6p789s5sg6s99p', melds: ['chi 123m'], tile: '7s', from: 2, dora: '8p' })).toEqual({
      yaku: ['prismatic-5p 1'],
      dora: ['dora 2', 'gold 1'],
      han: 4,
      fu: 30,
      limit: null,
      points: [0, 7_700, -7_700, 0],
      chips: [0, 1, -1, 0],
    });
  });

  test('gives way to a yaku that only comes from how the hand was won', () => {
    // The same hand on the last discard: Last Discard 1 is the yaku now, and the Prismatic 5p is nothing. 1 + 1 + 2 = 4.
    expect(settle({ hand: '4p5px6p789s5sg6s99p', melds: ['chi 123m'], tile: '7s', from: 2, dora: '8p', lastTile: true })).toMatchObject({
      yaku: ['last-discard 1'],
      han: 4,
      points: [0, 7_700, -7_700, 0],
      chips: [0, 1, -1, 0],
    });
  });
});

test('high fu: an open hand with a closed and a called kan of terminals and honors', () => {
  // Ankan 9999m 32, called kan 1111s 16, pon 3z 4 (a round wind), 22p pair 0, closed wait 2, base 20 = 74 -> 80 fu.
  // Round wind 1: 1 han 80 fu = 80 x 2^3 = 640 base points. x 4 = 2,560 -> 2,600.
  expect(settle({ hand: '22p46p', melds: ['ankan 9999m', 'daiminkan 1111s', 'pon 333z'], tile: '5p', from: 3 })).toMatchObject({
    yaku: ['round-wind 1'],
    fu: 80,
    points: [0, 2_600, 0, -2_600],
    chips: [0, 0, 0, 0],
  });
});

describe('several payments at once', () => {
  test('an Open Riichi yakuman and an ordinary riichi win on one tile, with honba and bets', () => {
    // North discards 5s without a riichi. East has Open Riichi and South a riichi; one more bet lies on the table.
    const hands: Deal['hands'] = ['123m123p99p789s34s', '234m678m234p6s7s8p8p', JUNK[2], '5s147m369p28s2356z'];
    const g = Game.deal({ hands, draws: '9m 9m 9s 9m', dora: '1z', ura: '3z' }, (s: MatchState) => {
      s.interrupted = true;
      s.honba = 2;
      s.bets = 1;
    });
    g.do(0, 'riichi', '9m', true).pass().do(1, 'riichi', '9m', false).pass().discard(2, '9s').discard(3, '5s', true);
    g.do(0, 'ron').do(1, 'ron');
    // East: a yakuman of 48,000 and 2 x 1,500, and the older bet, because East sits first after North. 10 chips and 1
    // for Ippatsu. South: Riichi 1, Ippatsu 1, Pinfu 1, All Simples 1 = 4 han 30 fu = 7,700, 3,000 for the honba, the
    // own bet back, 1 chip. North pays 48,000 + 3,000 + 7,700 + 3,000.
    expect(balance(g)).toEqual({ pointDeltas: [52_000, 11_700, 0, -61_700], chipDeltas: [11, 1, 0, -12] });
  });

  test('two players with Nagashi Mangan', () => {
    const g = Game.deal({ hands: JUNK as unknown as Deal['hands'], draws: '9p', dora: '8m', ura: '8m' }, (s) => {
      const own = (tile: '1ma' | '9sa' | '2ma') => [{ tile, drawn: false, riichi: false, calledBy: null }];
      s.seats[0]!.discards = own('1ma');
      s.seats[1]!.discards = own('2ma');
      s.seats[2]!.discards = own('9sa');
      s.seats[3]!.discards = [{ tile: '2mb', drawn: false, riichi: false, calledBy: null }];
      s.interrupted = true;
      s.honba = 1;
      s.bets = 1;
    });
    g.emptyWall().discard(0, '9p');
    // East: 4,000 from each. West: 4,000 from East, 2,000 from South and North. Each also gets 500 per honba and payer.
    // East: +12,000 + 1,500 + the bet 1,000 - 4,500 = +10,000. West: +8,000 + 1,500 - 4,500 = +5,000.
    // South and North: -4,500 - 2,500 = -7,000.
    expect(balance(g)).toEqual({ pointDeltas: [10_000, -7_000, 5_000, -7_000], chipDeltas: [0, 0, 0, 0] });
  });
});
