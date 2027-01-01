/** What a player is told about their own furiten: when it begins and ends, and for which tiles they wait. */
import { expect, test } from 'vitest';
import { kindName } from '../../src/engine/tiles';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { SEATS, type Seat } from '../../src/shared/seats';
import { Game, JUNK, type Deal } from '../support/deal';
import { checkView } from '../support/leaks';

/** East waits for 1s 4s. South holds 1s, West and North hold 4s. */
const READY = '234678m234p23s88s';
const hands = (east = READY, north = '4s19m369p2s123567z'): Deal['hands'] => [east, '1s258m147p36s1235z', '8s369m28p14s1236z', north];

/** What this seat is told, as `1s 4s`. No view may have a word about anybody else, and each says what the rules say. */
function told(game: Game, seat: Seat = 0): string | null {
  for (const each of SEATS) checkView(game.state, each);
  return viewFor(game.state, seat).furiten?.map(kindName).join(' ') ?? null;
}
const turnOf = (seat: Seat) => (state: MatchState) => state.step.type === 'turn' && state.step.seat === seat;

test('a missed win counts from the moment when the claim is closed until the next draw', () => {
  const game = Game.deal({ hands: hands(), draws: '9m 9p 9p 9s 9s' }).discard(0, '9m');
  expect(told(game)).toBeNull();
  game.discard(1, '1s', true);
  expect(game.options(0, 'ron')).toHaveLength(1);
  expect(told(game)).toBeNull();
  game.pass();
  expect(told(game)).toBe('1s 4s');
  // 4s would win as well, but it is not offered.
  game.discard(2, '4s', true);
  expect(game.options(0)).toEqual([]);
  expect(told(game)).toBe('1s 4s');
  game.drift(turnOf(0));
  expect(told(game)).toBeNull();
});

test('a call ends it too, and right after the call there is no wait', () => {
  const game = Game.deal({ hands: hands(), draws: '9m 9p 9p' }).discard(0, '9m').discard(1, '1s');
  expect(told(game)).toBe('1s 4s');
  game.discard(2, '8s', true).do(0, 'pon');
  expect(told(game)).toBeNull();
  game.discard(0, '2s');
  expect(told(game)).toBeNull();
});

test('a win missed for want of a yaku counts, although nothing was offered', () => {
  // 123m 789m 234p 24s 88s has no yaku without a riichi.
  const game = Game.deal({ hands: ['123789m234p24s88s', '3s258m147p69s1235z', JUNK[2], '19m369p15s12356z'], draws: '4z 9p' }).discard(0, '4z').discard(1, '3s', true);
  expect(game.options(0)).toEqual([]);
  expect(told(game)).toBe('3s');
});

test('after a riichi a missed win counts for the rest of the hand, with a drawn tile too', () => {
  const game = Game.deal({ hands: hands(), draws: '9m 9p 9p 9s 9s 7z' }).do(0, 'riichi', '9m', false).pass();
  expect(told(game)).toBeNull();
  game.discard(1, '1s');
  expect(told(game)).toBe('1s 4s');
  game.drift(turnOf(0));
  expect(viewFor(game.state, 0).drawn).not.toBeNull();
  expect(told(game)).toBe('1s 4s');
  game.do(0, 'discard').pass();
  expect(told(game)).toBe('1s 4s');
});

test('an own discard counts at once, with 14 tiles too, and until the wait is another one', () => {
  // Without the 1s, 23s and 88s are left.
  const game = Game.deal({ hands: hands('234678m234p123s8s'), draws: '8s 9p 9p 9s 5s' });
  expect(told(game)).toBeNull();
  game.do(0, 'discard', '1s');
  expect(told(game)).toBe('1s 4s');
  game.pass().drift(turnOf(0));
  expect(viewFor(game.state, 0).drawn).toBe('5sa');
  expect(told(game)).toBe('1s 4s');
  // 3s 5s wait for 4s alone, which is not in the river.
  game.do(0, 'discard', '2s');
  expect(told(game)).toBeNull();
});

test('a called discard still counts', () => {
  const game = Game.deal({ hands: ['234678m234p123s8s', '23s258m147p6s1235z', JUNK[2], '19m369p15s12356z'], draws: '8s' }).discard(0, '1s', true).do(1, 'chi');
  expect(game.state.seats[0]!.discards[0]!.calledBy).toBe(1);
  expect(told(game)).toBe('1s 4s');
});

test('a tile added to a pon counts when nobody has robbed it, a closed kan does not', () => {
  const holds: Deal['hands'] = [READY, '444s258m147p1235z', '8s369m28p6s12367z', '19m369p69s123567z'];
  const added = Game.deal({ hands: holds, draws: '9m 4s' }, (state) => {
    const south = state.seats[1]!;
    const tiles = south.concealed.filter((tile) => tile.startsWith('4s'));
    Object.assign(south, { concealed: south.concealed.filter((tile) => !tiles.includes(tile)), melds: [{ type: 'pon', tiles, called: tiles[0], from: 3 }] });
  }).discard(0, '9m').do(1, 'kakan');
  expect(added.options(0, 'ron')).toHaveLength(1);
  expect(told(added)).toBeNull();
  expect(told(added.pass())).toBe('1s 4s');

  const closed = Game.deal({ hands: holds, draws: '9m 4s' }).discard(0, '9m').do(1, 'ankan');
  expect(closed.options(0)).toEqual([]);
  expect(told(closed.pass())).toBeNull();
});

test('who passes first learns nothing while another player may still win on the tile', () => {
  const north = '345m678m345p23s55s';
  const game = Game.deal({ hands: hands(READY, north), draws: '9m 9p 9p' }).discard(0, '9m').discard(1, '1s', true);
  expect([0, 3].map((seat) => game.options(seat as Seat, 'ron').length)).toEqual([1, 1]);
  const others = () => SEATS.slice(1).map((seat) => JSON.stringify(viewFor(game.state, seat)));
  const before = others();
  game.do(0, 'pass');
  expect(told(game)).toBeNull();
  expect(viewFor(game.state, 0).decision).toBeNull();
  expect(others()).toEqual(before);
  game.do(3, 'pass');
  expect([told(game), told(game, 3)]).toEqual(['1s 4s', '1s 4s']);
});

test('all waits are named: every five that an Aka Chun can be, and the 13 of Thirteen Orphans', () => {
  const wide = Game.deal({ hands: ['234567m234p678s7zr', '19m147p36s12356z', JUNK[2], JUNK[3]], draws: '8s' }).do(0, 'discard', '8s');
  expect(told(wide)).toBe('2m 5m 8m 2p 5p 5s 8s 7z');
  const orphans = Game.deal({ hands: ['19m19p19s1234567z', '258m147p369s1235z', JUNK[2], JUNK[3]], draws: '1m' }).do(0, 'discard', '1m');
  expect(told(orphans)).toBe('1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z');
});

test('nobody is told anything without a ready hand, at the end of a hand, and in the next one', () => {
  const unready = Game.deal({ hands: [...JUNK] as Deal['hands'], draws: '1m' }).discard(0, '1m');
  for (const seat of SEATS) expect(told(unready, seat)).toBeNull();

  const game = Game.deal({ hands: hands(), draws: '9m 9p 9p 9s 9s' }).do(0, 'riichi', '9m', false).pass().discard(1, '1s');
  expect(told(game)).toBe('1s 4s');
  game.emptyWall().do(2, 'discard').pass();
  expect(game.state.result).not.toBeNull();
  expect(game.state.seats[0]!.missedWin).toBe(true);
  expect(told(game)).toBeNull();
  expect(told(game.next())).toBeNull();
});
