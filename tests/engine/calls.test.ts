import { describe, expect, test } from 'vitest';
import { remaining, swapKinds, timeoutAction } from '../../src/engine/legal';
import { IllegalAction, applyAction } from '../../src/engine/match';
import { kindName } from '../../src/engine/tiles';
import { Game, JUNK, chips, type Deal } from '../support/deal';

type Hands = Deal['hands'];

const EAST_WITH_4P = '4p147m39p147s1234z';
const discardNames = (g: Game, seat: 0 | 1 | 2 | 3) =>
  g.options(seat, 'discard').map((a) => (a.type === 'discard' ? a.tile.slice(0, 2) : ''));

test('chi offers every distinct choice of copies, and only to the next player', () => {
  const g = Game.deal({
    hands: [EAST_WITH_4P, '5pr5pg5px5p6p19m19s1234z', '56s23p258m35679s1z', JUNK[3]],
    draws: '9p',
  }).discard(0, '4p', true);
  expect(g.options(1, 'chi').map((a) => ('tiles' in a ? a.tiles : []))).toEqual([
    ['5pr', '6pa'],
    ['5pg', '6pa'],
    ['5px', '6pa'],
    ['5pa', '6pa'],
  ]);
  expect(g.options(2)).toEqual([]);

  g.do(1, 'chi', '5pg6p');
  const { melds, concealed } = g.state.seats[1]!;
  expect(melds).toEqual([{ type: 'chi', tiles: ['4pa', '5pg', '6pa'], called: '4pa', from: 0 }]);
  expect(concealed).toEqual(expect.arrayContaining(['5pr', '5px', '5pa']));
  expect(g.state.seats[0]!.discards[0]).toMatchObject({ tile: '4pa', calledBy: 1 });
  expect(g.state.step).toMatchObject({ type: 'turn', seat: 1, draw: null });
});

test('swap calling is not offered', () => {
  const g = Game.deal({ hands: [EAST_WITH_4P, '4567p19m19s12345z', JUNK[2], JUNK[3]], draws: '9p' });
  g.discard(0, '4p', true).do(1, 'chi', '56p');
  expect(discardNames(g, 1)).not.toContain('4p');
  expect(discardNames(g, 1)).not.toContain('7p');
  expect(discardNames(g, 1)).toHaveLength(9);
  const names = (kinds: number[]) => kinds.map(kindName);
  expect(names(swapKinds('chi', 4, ['4ma', '6ma']))).toEqual(['5m']);
  expect(names(swapKinds('chi', 6, ['5ma', '6ma']))).toEqual(['7m', '4m']);
  // 9m called with 7m 8m: the other end is 6m. 7m called with 8m 9m: there is no tile beyond.
  expect(names(swapKinds('chi', 8, ['7ma', '8ma']))).toEqual(['9m', '6m']);
  expect(names(swapKinds('chi', 6, ['8ma', '9ma']))).toEqual(['7m']);
  expect(names(swapKinds('pon', 27, ['1za', '1zb']))).toEqual(['1z']);
});

test('a call that would leave nothing to discard is not offered', () => {
  const g = Game.deal({ hands: [EAST_WITH_4P, '4567p19m19s12345z', JUNK[2], JUNK[3]], draws: '9p' });
  // Three melds and 4p 5p 6p 7p in hand: after chi with 5p 6p only 4p and 7p would be left.
  const hand = g.state.seats[1]!;
  const rest = hand.concealed.filter((t) => t[1] !== 'p');
  const meld = (tiles: typeof rest) => ({ type: 'pon' as const, tiles, called: tiles[0]!, from: 0 as const });
  hand.melds = [meld(rest.slice(0, 3)), meld(rest.slice(3, 6)), meld(rest.slice(6, 9))];
  hand.concealed = hand.concealed.filter((t) => t[1] === 'p');
  g.discard(0, '4p', true);
  expect(g.options(1, 'chi')).toEqual([]);
});

describe('pon and open kan', () => {
  const deal = {
    hands: ['5p147m369p47s1234z', '46p258m369s12356z', '5pr5pg5px19m147s11447z', JUNK[3]] as Hands,
    draws: '9p',
    replacements: '9m',
  };
  const start = () => Game.deal(deal).discard(0, '5p', true);

  test('pon offers each choice of copies, and kan takes all three', () => {
    const g = start();
    expect(g.options(2, 'pon').map((a) => ('tiles' in a ? a.tiles.join(' ') : ''))).toEqual([
      ...['5pr 5pg', '5pr 5px', '5pg 5px'],
    ]);
    expect(g.options(2, 'kan')).toEqual([{ type: 'kan', tiles: ['5pr', '5pg', '5px'] }]);
  });

  test('pon goes before chi, whoever answers first', () => {
    const chiFirst = start().do(1, 'chi');
    expect(chiFirst.state.step.type).toBe('claim');
    expect(chiFirst.do(2, 'pon', '5pr5px').state.step).toMatchObject({ type: 'turn', seat: 2 });
    // Nobody has to wait for an answer that cannot matter any more.
    expect(start().do(2, 'pon', '5pr5px').state.step).toMatchObject({ type: 'turn', seat: 2 });
    expect(start().do(1, 'chi').do(2, 'pass').state.step).toMatchObject({ type: 'turn', seat: 1 });
    expect(start().pass().state.step).toMatchObject({ type: 'turn', seat: 1, draw: 'wall' });
  });

  test('an open kan goes before chi as well, and the chi is forgotten', () => {
    const g = start().do(1, 'chi').do(2, 'kan');
    expect(g.state.step).toMatchObject({ type: 'turn', seat: 2, draw: 'rinshan' });
    expect(g.state.seats[1]!.melds).toEqual([]);
    expect(g.state.seats[1]!.concealed).toHaveLength(13);
  });

  test('an open kan reveals a dora and draws a replacement tile', () => {
    const before = start();
    const left = remaining(before.state);
    const g = before.do(2, 'kan');
    expect(g.state.step).toMatchObject({ type: 'turn', seat: 2, draw: 'rinshan' });
    expect(g.state.seats[2]!.drawn).toBe('9mb');
    expect(g.state.kans).toBe(1);
    expect(remaining(g.state)).toBe(left - 1);
  });

  test('after a call, time runs out on the last ordinary tile that may be discarded', () => {
    const g = start().do(2, 'pon', '5pr5px');
    expect(timeoutAction(g.state, 2)).toEqual({ type: 'discard', tile: '7za' });
  });
});

test('the Aka Chun is never a five in a call', () => {
  const g = Game.deal({ hands: [EAST_WITH_4P, '6p7zr258m258s14455z', JUNK[2], JUNK[3]], draws: '9p' });
  g.discard(0, '4p', true);
  expect(g.state.step).toMatchObject({ type: 'turn', seat: 1, draw: 'wall' });
});

test('the last discard cannot be called', () => {
  const hands = [EAST_WITH_4P, '56p44p19m19s12345z', JUNK[2], JUNK[3]] as Hands;
  const open = Game.deal({ hands, draws: '9p' }).discard(0, '4p', true);
  expect(open.options(1).map((a) => a.type)).toEqual(['chi', 'pon', 'pass']);
  const last = Game.deal({ hands, draws: '9p' }).emptyWall().discard(0, '4p', true);
  expect(last.state.step.type).toBe('result');
});

describe('own kans', () => {
  test('a closed kan keeps the hand closed and shows its dora at once', () => {
    const g = Game.deal({
      hands: ['1111m234567p88s9m', JUNK[1], '369m28p147s12367z', '258m369p28s23567z'],
      draws: '9m',
      replacements: '8s',
      dora: '1z2z',
    });
    g.do(0, 'ankan', '1111m');
    expect(g.state.events.list).toEqual([
      { type: 'ankan', seat: 0 },
      { type: 'dora', indicator: g.state.wall[128]! },
      { type: 'draw', seat: 0 },
    ]);
    // 8s completes 234567p 888s 99m with the kan, and it came from the dead wall.
    expect(g.state.step).toMatchObject({ type: 'turn', draw: 'rinshan' });
    expect(g.options(0, 'tsumo')).toHaveLength(1);
    expect(g.options(0, 'riichi').length).toBeGreaterThan(0);
  });

  test('a pon becomes a kan with the fourth tile, but not in the turn of the call', () => {
    const g = Game.deal({
      hands: ['147m369p258s1234z', '11z1z258m147p369s2z', '369m28p147s23567z', JUNK[3]],
      draws: '9p 9s 8s 8p 9m',
    });
    g.discard(0, '1z', true).do(1, 'pon');
    expect(g.options(1, 'kakan')).toEqual([]);
    g.discard(1, '2z');
    g.drift((s) => s.step.type === 'turn' && s.step.seat === 1);
    g.do(1, 'kakan', '1z');
    expect(g.state.seats[1]!.melds).toEqual([
      expect.objectContaining({ type: 'kakan', from: 0, called: '1za', tiles: expect.arrayContaining(['1zd']) }),
    ]);
    expect(g.state.seats[1]!.melds[0]!.tiles).toHaveLength(4);
    expect(g.state.step).toMatchObject({ type: 'turn', seat: 1, draw: 'rinshan' });
  });

  test('no fifth kan, and no kan without a tile left in the wall', () => {
    const deal = { hands: [JUNK[0], '1111s258m147p369s', '369m28p47s123667z', JUNK[3]] as Hands, draws: '9p 9s' };
    const offered = (change: (g: Game) => void) => {
      const g = Game.deal(deal);
      change(g);
      return g.discard(0, '9p').options(1, 'ankan').length;
    };
    expect(offered(() => {})).toBe(1);
    expect(offered((g) => (g.state.kans = 3))).toBe(1);
    expect(offered((g) => (g.state.kans = 4))).toBe(0);
    // One tile is left for South, and none after it.
    expect(offered((g) => (g.state.drawIndex = 121))).toBe(0);
    expect(offered((g) => (g.state.drawIndex = 120))).toBe(1);
  });
});

describe('robbing a kan', () => {
  // South pons 4s and adds the fourth. West waits for 4s and 7s with 5s 6s.
  const deal = {
    hands: ['4s147m369p28s1235z', '444s258m147p39s12z', '234m678m234p56s88s', JUNK[3]] as Hands,
    draws: '9p',
  };
  const start = () => {
    const g = Game.deal(deal);
    g.discard(0, '4s', true).do(2, 'pass').do(1, 'pon', '44s').discard(1, '2z');
    return g.drift((s) => s.step.type === 'turn' && s.step.seat === 1);
  };

  test('an added kan can be won on, and no dora is revealed', () => {
    const g = start();
    // Passing on 4s made West furiten until its own draw, which has come since.
    g.do(1, 'kakan', '4s');
    expect(g.state.step).toMatchObject({ type: 'claim', source: 'kakan', from: 1 });
    expect(g.options(3)).toEqual([]);
    g.do(2, 'ron');
    expect(g.state.result).toMatchObject({ reason: 'win', wins: [{ seat: 2, from: 1 }] });
    expect(g.state.kans).toBe(0);
  });

  test('if nobody robs it, the kan goes on and the missed win counts', () => {
    const g = start().do(1, 'kakan', '4s').do(2, 'pass');
    expect(g.state.kans).toBe(1);
    expect(g.state.seats[2]!.missedWin).toBe(true);
  });

  test('a closed kan can only be robbed by Thirteen Orphans', () => {
    const hands = (west: string) => ['9999s147m369p25s1z', '258m147p36s12345z', west, JUNK[3]] as Hands;
    const orphans = Game.deal({
      hands: hands('119m19p1s1234567z'),
      draws: '9p',
    }).do(0, 'ankan', '9999s');
    expect(orphans.options(2, 'ron')).toHaveLength(1);
    expect(orphans.do(2, 'ron').state.result!.wins[0]).toMatchObject({ seat: 2, from: 0 });
    const normal = Game.deal({
      hands: hands('234678m234p78s88p'),
      draws: '9p',
    }).do(0, 'ankan', '9999s');
    expect(normal.state.step).toMatchObject({ type: 'turn', seat: 0, draw: 'rinshan' });
  });
});

describe('the Golden Pei', () => {
  const hands = (west: string) =>
    ['4z147m369p258s123z', JUNK[1], west, '147m369p28s23567z'] as Hands;

  test('a pon with it takes one chip from the discarder, wherever the tile came from', () => {
    const held = Game.deal({ hands: hands('4zg4z369m28p147s123z'), draws: '9p' });
    expect(held.discard(0, '4z', true).do(2, 'pon').state.chips).toEqual(chips(-1, 0, 1, 0));
    const called = Game.deal({ hands: ['4zg147m369p258s123z', JUNK[1], '44z369m28p147s123z', JUNK[3]], draws: '9p' });
    expect(called.discard(0, '4zg', true).do(2, 'pon').state.chips).toEqual(chips(-1, 0, 1, 0));
  });

  test('a pon without it pays nothing, and an added Golden Pei then pays one chip each', () => {
    const g = Game.deal({ hands: hands('44z369m28p147s123z'), draws: '9p 9s 9m', replacements: '1p' });
    g.discard(0, '4z', true).do(2, 'pon');
    expect(g.state.chips).toEqual(chips(0, 0, 0, 0));
    // Put the Golden Pei on top of the wall for the next draw of West.
    const { wall, drawIndex } = g.state;
    const at = drawIndex + 3;
    wall[wall.indexOf('4zg')] = wall[at]!;
    wall[at] = '4zg';
    g.discard(2, '1z').drift((s) => s.step.type === 'turn' && s.step.seat === 2);
    expect(g.do(2, 'kakan').state.chips).toEqual(chips(-1, -1, 3, -1));
  });

  test('any kan with it pays one chip each, once', () => {
    const open = Game.deal({ hands: hands('4zg44z369m28p147s12z'), draws: '9p' });
    expect(open.discard(0, '4z', true).do(2, 'kan').state.chips).toEqual(chips(-1, -1, 3, -1));
    const closed = Game.deal({
      hands: ['4zg444z1111m369p25s', JUNK[1], JUNK[2], '258m469p28s23567z'],
      draws: '9s 9s',
      replacements: '9s',
    });
    closed.do(0, 'ankan', '4444z');
    expect(closed.state.chips).toEqual(chips(3, -1, -1, -1));
    expect(closed.do(0, 'ankan', '1111m').state.chips).toEqual(chips(3, -1, -1, -1));
  });
});

test('an action that was not offered is refused, and the given state never changes', () => {
  const g = Game.deal({ hands: [EAST_WITH_4P, JUNK[1], JUNK[2], JUNK[3]], draws: '9p' });
  const before = JSON.stringify(g.state);
  expect(() => applyAction(g.state, 0, { type: 'tsumo' })).toThrow(IllegalAction);
  expect(() => applyAction(g.state, 1, { type: 'discard', tile: '2ma' })).toThrow(IllegalAction);
  expect(() => applyAction(g.state, 0, { type: 'discard', tile: '2ma' })).toThrow(IllegalAction);
  applyAction(g.state, 0, { type: 'discard', tile: '4pa' });
  expect(JSON.stringify(g.state)).toBe(before);
});
