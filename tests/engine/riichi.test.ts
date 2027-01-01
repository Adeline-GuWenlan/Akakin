import { describe, expect, test } from 'vitest';
import type { Seat } from '../../src/shared/seats';
import { turnOptions } from '../../src/engine/legal';
import type { Meld } from '../../src/engine/scoring/types';
import { DEAD_WALL } from '../../src/engine/wall';
import { viewFor } from '../../src/engine/view';
import { kindName } from '../../src/engine/tiles';
import { Game, JUNK, type Deal } from '../support/deal';
import { checkText, checkView } from '../support/leaks';

type Hands = Deal['hands'];
/** Tenpai on 4s 7s with 5s 6s after discarding the drawn 9m. */
const READY = '234678m234p56s88s';
const QUIET: Hands = [READY, '258m147p369s1235z', '369m28p147s12367z', '19m369p28s123567z'];
const deal = (change?: Parameters<typeof Game.deal>[1]) => Game.deal({ hands: QUIET, draws: '9m 9p 9p 9s' }, change);

describe('declaring', () => {
  test('both kinds are offered with every discard that keeps the hand tenpai', () => {
    const g = deal();
    const offered = g.options(0, 'riichi').map((a) => (a.type === 'riichi' ? `${a.tile.slice(0, 2)} ${a.open}` : ''));
    // 234m 789m is as good as 234m 678m, so the 6m may go as well.
    expect(offered).toEqual(['6m false', '6m true', '9m false', '9m true']);
  });

  test('a riichi bet is paid once nobody won on the discard', () => {
    const g = deal().do(0, 'riichi', '9m', false);
    expect(g.pass().state).toMatchObject({ bets: 1, points: [24_000, 25_000, 25_000, 25_000] });
    expect(g.state.seats[0]!.riichi).toMatchObject({ established: true, double: true });
    expect(g.state.seats[0]!.ippatsu).toBe(true);
  });

  test('another player who wins takes the riichi bet; an Open Riichi leaves nothing to take', () => {
    // South waits for 6s 9s. West discards the 9s after East's riichi.
    const hands: Hands = [READY, '234m345p78s11p222z', JUNK[2], '19m369p28s13567z'];
    const play = (open: boolean) => {
      const g = Game.deal({ hands, draws: '9m 9p 9s', dora: '1z', ura: '1z' }, (s) => (s.interrupted = true));
      g.do(0, 'riichi', '9m', open).pass();
      expect(g.state).toMatchObject({ bets: open ? 0 : 1, points: [open ? 25_000 : 24_000, 25_000, 25_000, 25_000] });
      return g.discard(1, '9p').discard(2, '9s', true).do(1, 'ron').state;
    };
    const [closed, open] = [play(false), play(true)];
    const value = open.result!.pointDeltas[1]!;
    expect(value).toBeGreaterThan(0);
    expect(open.points).toEqual([25_000, 25_000 + value, 25_000 - value, 25_000]);
    expect(closed.points).toEqual([24_000, 25_000 + value + 1_000, 25_000 - value, 25_000]);
    expect(closed.result!.bets).toBe(1);
    expect(closed.bets).toBe(0);
  });

  test('a riichi whose discard deals in is not established and pays no bet', () => {
    const hands: Hands = [READY, '78m234p345s55522z', JUNK[2], '19m369p128s12367z'];
    const g = Game.deal({ hands, draws: '9m' }).do(0, 'riichi', '9m', false).do(1, 'ron');
    expect(g.state.bets).toBe(0);
    expect(g.state.seats[0]!.riichi!.established).toBe(false);
    expect(g.state.result!.pointDeltas.reduce((a, b) => a + b, 0)).toBe(0);
    expect(g.state.points.reduce((a, b) => a + b, 0)).toBe(100_000);
  });

  test('without 1,000 points only Open Riichi is possible, because it needs no bet', () => {
    const g = deal((s) => (s.points = [900, 25_000, 25_000, 49_100]));
    // Options are fixed when a turn starts, so let a round pass.
    g.discard(0, '9m').drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    expect(g.options(0, 'riichi').every((a) => a.type === 'riichi' && a.open)).toBe(true);
    expect(g.options(0, 'riichi').length).toBeGreaterThan(0);
  });

  test('an open hand, or an empty wall, cannot declare', () => {
    const g = Game.deal({ hands: ['234m1z147p258s234z', '34678m234p56s11z8s', JUNK[2], '19m3689p28s23567z'], draws: '9p' });
    g.discard(0, '1z', true).do(1, 'pon').discard(1, '8s').drift((s) => s.step.type === 'turn' && s.step.seat === 1);
    expect(g.options(1, 'riichi')).toEqual([]);
    const last = deal().discard(0, '9m');
    // West, North and East draw the last three tiles.
    last.state.drawIndex = DEAD_WALL - 3;
    last.drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    expect(last.state.drawIndex).toBe(DEAD_WALL);
    expect(last.options(0, 'riichi')).toEqual([]);
  });

  test('chi, pon and both open kans rule a riichi out, and a closed kan does not', () => {
    const offered = (type: Meld['type']) => {
      // 1z or 1m to discard, and 234m 678m 88s 56s wait for 4s 7s next to the meld.
      const g = Game.deal({ hands: ['234678m56s88s999p', JUNK[1], JUNK[2], '19m36p28s1235677z'], draws: '1z' });
      const hand = g.state.seats[0]!;
      const tiles = hand.concealed.filter((tile) => tile[1] === 'p');
      const closed = type === 'ankan';
      hand.melds = [{ type, tiles, called: closed ? null : tiles[0]!, from: closed ? null : 3 }];
      hand.concealed = hand.concealed.filter((tile) => tile[1] !== 'p');
      return turnOptions(g.state, 0, 'wall', []).filter((action) => action.type === 'riichi').length;
    };
    expect(offered('ankan')).toBeGreaterThan(0);
    for (const type of ['chi', 'pon', 'daiminkan', 'kakan'] as const) expect(offered(type)).toBe(0);
  });

  test('a later riichi is not a double riichi', () => {
    const g = deal().discard(0, '9m').drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    g.do(0, 'riichi', undefined, false);
    expect(g.state.seats[0]!.riichi!.double).toBe(false);
  });
});

describe('after riichi', () => {
  test('only the drawn tile can be discarded', () => {
    const g = deal().do(0, 'riichi', '9m', false).pass().drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    expect(g.options(0).every((a) => a.type === 'discard' || a.type === 'tsumo')).toBe(true);
    expect(g.options(0, 'discard')).toEqual([{ type: 'discard', tile: g.state.seats[0]!.drawn }]);
  });

  test('ippatsu ends with the next own discard, or with any call', () => {
    const own = deal().do(0, 'riichi', '9m', false).pass();
    own.drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    expect(own.state.seats[0]!.ippatsu).toBe(true);
    own.do(0, 'discard');
    expect(own.state.seats[0]!.ippatsu).toBe(false);

    const hands: Hands = [READY, JUNK[1], '99m36m28p147s1236z', '1m369p128s123567z'];
    const called = Game.deal({ hands, draws: '9m' }).do(0, 'riichi', '9m', false).do(2, 'pon');
    expect(called.state.seats[0]!.riichi!.established).toBe(true);
    expect(called.state.seats[0]!.ippatsu).toBe(false);
    expect(called.state.bets).toBe(1);
  });

  const kan = (hand: string, tile: string) => {
    const hands: Hands = [hand, '19m1p2z', '19p1s2z', '19s1m2z'];
    const g = Game.deal({ hands: hands, draws: '4z' });
    g.do(0, 'riichi', '4z', false).pass();
    const { wall, drawIndex } = g.state;
    const wanted = g.state.wall.findIndex((t, i) => i >= drawIndex && t.startsWith(tile));
    // South has drawn already, so East comes after West and North.
    [wall[drawIndex + 2], wall[wanted]] = [wall[wanted]!, wall[drawIndex + 2]!];
    g.state.interrupted = true;
    g.drift((s) => s.step.type !== 'turn' || s.step.seat === 0);
    return g.options(0, 'ankan').length;
  };

  test('a closed kan must keep the waits and the shape', () => {
    // 111z is a triplet in every reading.
    expect(kan('111z234m678p66s23s', '1z')).toBe(1);
    // 3334s waits for 2s 4s 5s. With the kan only 4s is left.
    expect(kan('3334s234m678p678m', '3s')).toBe(0);
    // 222333444m can also be read as three sequences, although the waits would stay the same.
    expect(kan('222333444m1p78s1p', '3m')).toBe(0);
  });
});

describe('Open Riichi', () => {
  test('costs nothing and shows the tiles around the wait to the others, and nothing else', () => {
    const g = deal().do(0, 'riichi', '9m', true).pass();
    expect(g.state).toMatchObject({ bets: 0, points: [25_000, 25_000, 25_000, 25_000] });
    for (const seat of [1, 2, 3] as const) {
      const view = viewFor(g.state, seat);
      expect(view.players[0]).toMatchObject({ riichi: 'open', concealedCount: 13 });
      expect(view.players[0]!.shown).toEqual(['5sa', '6sa']);
      const text = JSON.stringify(view);
      for (const tile of g.state.seats[0]!.concealed) expect(text.includes(tile), tile).toBe(['5sa', '6sa'].includes(tile));
      expect(text).not.toMatch(/wait/i);
      checkView(g.state, seat);
      expect(() => checkText(`${text} 8sa`, g.state, seat)).toThrow(/hidden tile 8sa/);
    }
    expect(viewFor(g.state, 0).players[0]!.shown).toEqual(['5sa', '6sa']);
  });

  test('a closed kan leaves the shown tiles alone', () => {
    const g = Game.deal({ hands: ['111z234m678p66s23s', '258m147p369s235z', '369m28p147s2367z', '19m369p28s23567z'], draws: '9m 9p 9p 9s 1z' });
    g.do(0, 'riichi', '9m', true).pass().drift((s) => s.step.type === 'turn' && s.step.seat === 0);
    g.do(0, 'ankan').pass();
    expect(g.state.seats[0]!.melds).toHaveLength(1);
    expect(viewFor(g.state, 1).players[0]).toMatchObject({ shown: ['2sa', '3sa'], concealedCount: 10 });
  });

  test('the wait is complete when a held Aka Chun can be any five', () => {
    const hands: Hands = ['123m456p467899s7zr', JUNK[1], JUNK[2], QUIET[3]];
    const g = Game.deal({ hands, draws: '9m' }).do(0, 'riichi', '9m', true);
    // With the Aka Chun as 5s, 4567899s waits for 3s (345 678), 6s (456 678) and 9s (456 789).
    expect(g.state.seats[0]!.riichi!.waits.map(kindName)).toEqual(['3s', '6s', '9s']);
  });

  test('an ordinary riichi shows nothing', () => {
    const g = deal().do(0, 'riichi', '9m', false).pass();
    expect(viewFor(g.state, 1).players[0]).toMatchObject({ riichi: 'riichi', shown: null });
  });
});

describe('furiten', () => {
  /** East is ready for 4s 7s. South, West and North hold 4s or 7s to discard. */
  const hands = (east = READY): Hands => [east, '4s258m147p39s1235z', '7s369m28p14s12367z', '4s19m369p2s123567z'];
  const turnOf = (seat: Seat) => (s: Game['state']) => s.step.type === 'turn' && s.step.seat === seat;

  test('a discard that completes the hand is offered', () => {
    const g = Game.deal({ hands: hands(), draws: '9m 9p' }).discard(0, '9m').discard(1, '4s', true);
    expect(g.options(0).map((a) => a.type)).toEqual(['ron', 'pass']);
  });

  test('any wait among the own discards removes every Ron, even one that was called away', () => {
    const g = Game.deal({ hands: hands('234678m234p567s8s'), draws: '8s 9p' });
    // East holds 5678s 8s. Discarding 7s leaves 56s 88s and a wait on 4s 7s.
    g.discard(0, '7s');
    g.state.seats[0]!.discards[0]!.calledBy = 2;
    g.discard(1, '4s', true);
    expect(g.options(0)).toEqual([]);
  });

  test('a missed win blocks Ron until the next own draw', () => {
    const g = Game.deal({ hands: hands(), draws: '9m 9p 9p 9s' }).discard(0, '9m').discard(1, '4s');
    expect(g.discard(2, '7s', true).options(0)).toEqual([]);
    g.pass().drift(turnOf(0));
    expect(g.state.seats[0]!.missedWin).toBe(false);
  });

  test('a win missed for want of a yaku counts as well', () => {
    // 123m 789m 234p 35s 88s has no yaku without riichi. A two-sided wait would be Pinfu.
    const g = Game.deal({ hands: hands('123789m234p35s88s'), draws: '4z 9p' }).discard(0, '4z').discard(1, '4s', true);
    expect(g.options(0)).toEqual([]);
    expect(g.state.seats[0]!.missedWin).toBe(true);
  });

  test('after riichi a missed win blocks Ron for the rest of the hand, but not Tsumo', () => {
    const g = Game.deal({ hands: hands(), draws: '9m 9p 9p 9s 4s' });
    g.do(0, 'riichi', '9m', false).pass().discard(1, '4s').drift(turnOf(0));
    expect(g.state.seats[0]!.missedWin).toBe(true);
    expect(g.options(0, 'tsumo')).toHaveLength(1);
    g.do(0, 'discard').pass();
    expect(g.state.seats[0]!.missedWin).toBe(true);
  });

  test('a discarded Aka Chun is a Chun, so it does not cause furiten on fives', () => {
    const waiting = '234678m234p46s88s';
    const five: Hands = [waiting, '5s258m147p39s1235z', JUNK[2], QUIET[3]];
    const g = Game.deal({ hands: five, draws: '7zr 9p' });
    // Drawn as the winning 5s, but discarded instead.
    expect(g.options(0, 'tsumo')).toHaveLength(1);
    g.discard(0, '7zr').discard(1, '5s', true);
    expect(g.options(0, 'ron')).toHaveLength(1);
  });

  test('a held Aka Chun widens the furiten: every five it could be counts', () => {
    const wide = '234m234p789s88s6s7zr';
    const g = Game.deal({ hands: [wide, '4s258m147p39s1235z', JUNK[2], QUIET[3]], draws: '7s 9p' }).discard(0, '7s');
    // 6s and a five of sou wait for 4s and 7s, and 7s is in the river.
    expect(g.discard(1, '4s', true).options(0)).toEqual([]);
  });

  test('a furiten player is told exactly what a player without a claim is told', () => {
    const furiten = Game.deal({ hands: hands('234678m234p567s8s'), draws: '8s 9p' }).discard(0, '7s').discard(1, '4s');
    const other = Game.deal({ hands: hands('234678m234p567s8s'), draws: '8s 9p' }).discard(0, '7s').discard(1, '9p');
    const [a, b] = [furiten, other].map((g) => viewFor(g.state, 0));
    const shape = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(shape)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
          : typeof value;
    expect(shape(a)).toEqual(shape(b));
    expect(a!.decision).toBeNull();
    // Both have discarded 7s, and are told so. Nothing says that this 4s would have won.
    const { furiten: told, ...rest } = a!;
    expect(told).toEqual([21, 24]);
    expect(b!.furiten).toEqual(told);
    expect(JSON.stringify(rest)).not.toMatch(/furiten|missed|established/i);
  });
});
