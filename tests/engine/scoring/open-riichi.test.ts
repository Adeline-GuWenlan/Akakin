/**
 * The three outcomes of Open Riichi, played through the engine from the declaration to the balances of all four seats.
 * East holds 234m 678m 234p 56s 88s with a red 3m and waits for 4s and 7s: Pinfu 1, All Simples 1, red 1, 1 chip.
 */
import { describe, expect, test } from 'vitest';
import { Game, JUNK, chips, type Deal } from '../../support/deal';

const EAST = '24m3mr678m234p56s88s';
/** Ready for 1m and 4m after one discard. */
const SOUTH_READY = '123456789p11z23m';
/** The indicators point to 2z and 3z. Neither is in any winning hand here. */
const INDICATORS = { dora: '1z', ura: '2z' };

const start = (deal: Deal) =>
  Game.deal({ ...INDICATORS, ...deal }, (s) => {
    // Not the first go-around, so there is no first-turn riichi.
    s.interrupted = true;
  });

const summary = (g: Game) => {
  const { wins, pointDeltas, chipDeltas, points, chipTotals } = g.state.result!;
  return {
    yaku: Object.fromEntries(
      wins.map(({ seat, result }) => [seat, result.yaku.map((y) => (y.yakuman ? y.id : `${y.id} ${y.han}`)).sort()]),
    ),
    pointDeltas,
    chipDeltas,
    points,
    chipTotals,
  };
};

describe('Tsumo: 2 han', () => {
  // East declares with 9m, everybody discards what they draw, and East draws 9s, then 4s.
  const play = (open: boolean) => {
    const g = start({ hands: [EAST, JUNK[1], JUNK[2], JUNK[3]], draws: '9m 9p 9p 9s 9s 9p 9m 9s 4s' });
    g.do(0, 'riichi', '9m', open).pass().discards(1, '9p9p9s');
    // The own discard ends the ippatsu.
    g.discard(0, '9s').discards(1, '9p9m9s');
    return g.do(0, 'tsumo');
  };

  test('and no deposit', () => {
    // Open Riichi 2, Tsumo 1, Pinfu 1, All Simples 1, red 1 = 6 han, a haneman: 6,000 from each. 1 chip from each.
    expect(summary(play(true))).toEqual({
      yaku: { 0: ['all-simples 1', 'open-riichi 2', 'pinfu 1', 'tsumo 1'] },
      pointDeltas: [18_000, -6_000, -6_000, -6_000],
      chipDeltas: [3, -1, -1, -1],
      points: [43_000, 19_000, 19_000, 19_000],
      chipTotals: chips(3, -1, -1, -1),
    });
  });

  test('an ordinary riichi is 1 han, and its deposit comes back', () => {
    // 5 han, a mangan: 4,000 from each, and the own 1,000.
    expect(summary(play(false))).toEqual({
      yaku: { 0: ['all-simples 1', 'pinfu 1', 'riichi 1', 'tsumo 1'] },
      pointDeltas: [13_000, -4_000, -4_000, -4_000],
      chipDeltas: [3, -1, -1, -1],
      points: [37_000, 21_000, 21_000, 21_000],
      chipTotals: chips(3, -1, -1, -1),
    });
  });
});

describe('Ron', () => {
  test('on a player already in riichi: 2 han', () => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], JUNK[3]], draws: '9m 9s 9p 9m 9s 4s' });
    g.do(0, 'riichi', '9m', true).pass();
    // South pays 1,000 for an ordinary riichi. Later South draws the 4s and has to discard it.
    g.do(1, 'riichi', '9s', false).pass().discards(2, '9p9m9s').discard(1, '4s', true).do(0, 'ron');
    // Open Riichi 2, Pinfu 1, All Simples 1, red 1 = 5 han, a mangan of 12,000. East also takes the 1,000. 1 chip.
    expect(summary(g)).toEqual({
      yaku: { 0: ['all-simples 1', 'open-riichi 2', 'pinfu 1'] },
      pointDeltas: [13_000, -12_000, 0, 0],
      chipDeltas: [1, -1, 0, 0],
      points: [38_000, 12_000, 25_000, 25_000],
      chipTotals: chips(1, -1, 0, 0),
    });
  });

  test('on a player in Open Riichi, which is a riichi as well: 2 han', () => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], JUNK[3]], draws: '9m 9s 9p 9m 9s 4s' });
    g.do(0, 'riichi', '9m', true).pass();
    g.do(1, 'riichi', '9s', true).pass().discards(2, '9p9m9s').discard(1, '4s', true).do(0, 'ron');
    // The same mangan, and no deposit anywhere.
    expect(summary(g)).toMatchObject({ points: [37_000, 13_000, 25_000, 25_000], chipTotals: chips(1, -1, 0, 0) });
  });

  test('on a player without riichi: a yakuman with its chips', () => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], JUNK[3]], draws: '9m 4s' });
    g.do(0, 'riichi', '9m', true).pass().discard(1, '4s', true).do(0, 'ron');
    // 48,000 for the dealer. 10 chips, 1 for the red 3m and 1 for ippatsu.
    expect(summary(g)).toEqual({
      yaku: { 0: ['open-riichi'] },
      pointDeltas: [48_000, -48_000, 0, 0],
      chipDeltas: [12, -12, 0, 0],
      points: [73_000, -23_000, 25_000, 25_000],
      chipTotals: chips(12, -12, 0, 0),
    });
    expect(g.state.result!.last).toBe(true);
  });

  test.each([
    ['ordinary', false],
    ['Open', true],
  ])('on the discard that declares an %s riichi: not established, so a yakuman, and no deposit', (_, open) => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], JUNK[3]], draws: '9m 4s' });
    g.do(0, 'riichi', '9m', true).pass().do(1, 'riichi', '4s', open).do(0, 'ron');
    expect(summary(g)).toMatchObject({
      yaku: { 0: ['open-riichi'] },
      points: [73_000, -23_000, 25_000, 25_000],
      chipTotals: chips(12, -12, 0, 0),
    });
    expect(g.state.bets).toBe(0);
  });

  test('on a robbed kan of a player without riichi: a yakuman', () => {
    const g = start({ hands: [EAST, JUNK[1], JUNK[2], JUNK[3]], draws: '9m 9p' });
    // South has called three 4s before, and holds the last one.
    const south = g.state.seats[1]!;
    south.concealed = ['4sd', '2ma', '5ma', '8mb', '1pa', '7pa', '3sb', '9sa', '1za', '2za'];
    south.melds = [{ type: 'pon', tiles: ['4sa', '4sb', '4sc'], called: '4sa', from: 3 }];
    g.do(0, 'riichi', '9m', true).pass().do(1, 'kakan', '4s').do(0, 'ron');
    expect(summary(g)).toMatchObject({
      yaku: { 0: ['open-riichi'] },
      pointDeltas: [48_000, -48_000, 0, 0],
      chipDeltas: [12, -12, 0, 0],
    });
  });
});

describe('two winners', () => {
  /** North waits for 4s and 7s too: All Simples 1 and Pinfu 1. */
  const NORTH = '678m678p234p22s56s';

  test('an Open Riichi and an ordinary hand are settled each by its own rule', () => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], NORTH], draws: '9m 4s' });
    g.do(0, 'riichi', '9m', true).pass().discard(1, '4s', true).do(0, 'ron').do(3, 'ron');
    // East: a yakuman, 48,000 and 12 chips. North: 2 han 30 fu = 2,000 and no chip.
    expect(summary(g)).toEqual({
      yaku: { 0: ['open-riichi'], 3: ['all-simples 1', 'pinfu 1'] },
      pointDeltas: [48_000, -50_000, 0, 2_000],
      chipDeltas: [12, -12, 0, 0],
      points: [73_000, -25_000, 25_000, 27_000],
      chipTotals: chips(12, -12, 0, 0),
    });
  });

  test('with the discarder in riichi, an Open Riichi and an ordinary riichi are 2 han and 1 han', () => {
    const g = start({ hands: [EAST, SOUTH_READY, JUNK[2], NORTH], draws: '9m 9s 9p 9m 9s 4s' });
    g.do(0, 'riichi', '9m', true).pass().do(1, 'riichi', '9s', false).pass().discard(2, '9p');
    g.do(3, 'riichi', '9m', false).pass().discard(0, '9s').discard(1, '4s', true).do(0, 'ron').do(3, 'ron');
    // East: 5 han, 12,000 and 1 chip. North: Riichi 1, Ippatsu 1, Pinfu 1, All Simples 1 = 4 han 30 fu = 7,700, 1 chip.
    // North is first after South and gets its own 1,000 back and South's 1,000. (East is behind North in turn order.)
    expect(summary(g)).toEqual({
      yaku: { 0: ['all-simples 1', 'open-riichi 2', 'pinfu 1'], 3: ['all-simples 1', 'ippatsu 1', 'pinfu 1', 'riichi 1'] },
      pointDeltas: [12_000, -19_700, 0, 9_700],
      chipDeltas: [1, -2, 0, 1],
      points: [37_000, 4_300, 25_000, 33_700],
      chipTotals: chips(1, -2, 0, 1),
    });
  });

  test('two Open Riichi hands are each a yakuman against a player without riichi', () => {
    const g = start({ hands: [EAST, '9m258m147p369s123z', JUNK[2], NORTH], draws: '9m 9s 9p 9m 9s 4s' });
    g.do(0, 'riichi', '9m', true).pass().discard(1, '9s').discard(2, '9p').do(3, 'riichi', '9m', true).pass();
    g.discard(0, '9s').discard(1, '4s', true).do(0, 'ron').do(3, 'ron');
    // East's ippatsu is over: 48,000, 10 + 1 chips. North has ippatsu: 32,000, 10 + 1 chips.
    expect(summary(g)).toMatchObject({
      pointDeltas: [48_000, -80_000, 0, 32_000],
      chipDeltas: [11, -22, 0, 11],
    });
  });
});

test('the declaration is counted once: 2 han, and 1 more in the first go-around', () => {
  const g = Game.deal({ ...INDICATORS, hands: [EAST, JUNK[1], JUNK[2], JUNK[3]], draws: '9m 9p 9p 9s 4s' });
  g.do(0, 'riichi', '9m', true).pass().discards(1, '9p9p9s').do(0, 'tsumo');
  // Open Riichi 2, first turn 1, Ippatsu 1, Tsumo 1, Pinfu 1, All Simples 1, red 1 = 8 han, a baiman: 8,000 each.
  // 2 chips from each: ippatsu and the red 3m.
  expect(summary(g)).toMatchObject({
    yaku: { 0: ['all-simples 1', 'double-riichi 1', 'ippatsu 1', 'open-riichi 2', 'pinfu 1', 'tsumo 1'] },
    pointDeltas: [24_000, -8_000, -8_000, -8_000],
    chipDeltas: [6, -2, -2, -2],
  });
});
