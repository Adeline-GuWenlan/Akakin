/** Which tiles an Open Riichi shows. */
import { describe, expect, test } from 'vitest';
import type { Meld } from '../../src/engine/scoring/types';
import { kanKeepsRiichiHand, shownTiles, shownWaits, waits } from '../../src/engine/shape';
import { TILES, isSpecial, kindName, kindOf, sortTiles, type TileId } from '../../src/engine/tiles';
import { viewFor } from '../../src/engine/view';
import type { Seat } from '../../src/shared/seats';
import { Game, tiles } from '../support/deal';
import { face, readBy, waitsOf, type Seen } from '../support/plain-waits';
import { seededRandom } from '../support/players';
import { randomWin } from '../support/random-hands';

const names = (shown: readonly TileId[]) => shown.map((tile) => (isSpecial(tile) ? tile : tile.slice(0, 2))).join(' ');
const show = (hand: string, melds: Meld[] = []) => names(shownTiles(tiles(hand), melds));
const waitNames = (hand: string) => waits(tiles(hand), []).map(kindName).join(' ');

const ORPHANS = '1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z';
test.each([
  ['123m456p789m99p68s', '6s 8s', '7s'],
  ['123m456p99m23456s', '2s 3s 4s 5s 6s', '1s 4s 7s'],
  ['123m99p23456789s', '2s 3s 4s 5s 6s', '1s 4s 7s'],
  ['123m456p789s2288s', '2s 2s 8s 8s', '2s 8s'],
  ['123m456p789s111z5s', '5s', '5s'],
  ['123m456p789m2345s', '2s 3s 4s 5s', '2s 5s'],
  ['123m456p789m3334s', '3s 3s 3s 4s', '2s 4s 5s'],
  ['123m456p2223456s', '2s 2s 2s 3s 4s 5s 6s', '1s 3s 4s 6s 7s'],
  ['123m99p22334455s', '9p 9p 2s 2s 3s 3s 4s 4s 5s 5s', '9p 2s 5s'],
  ['1133m5577p2299s5z', '5z', '5z'],
  ['19m19p19s1234567z', ORPHANS, ORPHANS],
  ['123m456p789m99p34s', '3s 4s', '2s 5s'],
  // Without Seven Pairs 6m 6m 2p 2p would be enough, so the 2m say that there are pairs. Nothing more has to be shown.
  ['222m66m22p334455s', '2m 2m 2m 6m 6m 2p 2p', '2m 6m 2p'],
  ['66m22p111333444s', '6m 6m 2p 2p', '6m 2p'],
  ['119m19p19s123456z', `1m ${ORPHANS.replace(' 7z', '')}`, '7z'],
])('%s shows %s', (hand, shown, wait) => {
  // The rows use ordinary copies as far as there are any.
  expect(shownTiles(tiles(hand), []).map((tile) => tile.slice(0, 2)).join(' ')).toBe(shown);
  expect(waitNames(hand)).toBe(wait);
});

describe('special tiles', () => {
  test('an Aka Chun is shown if the wait needs it as a five', () => {
    expect(show('123m456p789s11z3s7zr')).toBe('3s 7zr');
    expect(show('123m456p4678s99s7zr')).toBe('4s 6s 7s 8s 7zr');
    expect(show('123m456p789s234s7zr')).toBe('2s 3s 4s 7zr');
  });

  test('an Aka Chun stays hidden if the rest explains the wait', () => {
    expect(show('123m456p4s6s7zr99s68m')).toBe('6m 8m');
    expect(show('123m456p77z7zr99s68m')).toBe('6m 8m');
  });

  test('ordinary copies go before red, gold and prismatic ones', () => {
    // 45567p waits for 3p 6p. One of the fives stays hidden, with 6p 7p.
    expect(show('123m789s99s4p5pr5p67p')).toBe('4p 5p');
    expect(show('123m789s99s4p5px5pg67p')).toBe('4p 5pg');
  });

  test('a kind of which the player holds all four is no wait of the shown tiles', () => {
    const kan: Meld = { type: 'ankan', tiles: tiles('2222s'), called: null, from: null };
    expect(show('123m456p99m34s', [kan])).toBe('3s 4s');
    expect(waits(tiles('123m456p99m34s'), [kan]).map(kindName)).toEqual(['5s']);
  });
});

/** What another player sees of this hand after an Open Riichi. */
const seenOf = (concealed: readonly TileId[], melds: readonly Meld[], shown: readonly TileId[]): Seen => ({
  shown,
  kans: melds.map((meld) => meld.tiles),
  hidden: concealed.length - shown.length,
});

/** The tiles that can be discarded into this hand. The player holds all four of every other kind that somebody reads. */
function expectRead(seen: Seen, concealed: readonly TileId[], melds: readonly Meld[], what: string): void {
  const real = waitsOf(concealed, [...melds]);
  const read = readBy(seen);
  const held = concealed.map(face);
  const possible = [...read].filter((name) => held.filter((n) => n === name).length < 4);
  expect(possible.sort(), what).toEqual([...real].sort());
}

/**
 * Each row has two hands that showed the same tiles until 2027-01-01 and did not wait for the same. In brackets: the tiles
 * that both have. The reader cannot tell them apart, so one of them has to show more.
 */
const ALIKE: [both: string, first: string, second: string, shows: [number, number]][] = [
  ['444m5mg77z7zr', '123m444z', '112233m', [7, 13]],
  ['5mr5mg33p3pr5pg7zr', '333s678s', '667788s', [7, 13]],
  ['34p555p66z', '34p789p7zr', '789m333s', [10, 7]],
  ['5mr5mg3344p7zr', '444m444s', '112233s', [7, 13]],
  ['3sr45567s7zr', '45sg6678s'.replace('45sg', '4s5sg'), '888p333z', [10, 7]],
  ['5sr666s77z7zr', '7sg89s666z', '5mr5mg6677m', [7, 13]],
  ['23s33s3sr4444s7zr', '55s5sg', '888p', [13, 10]],
];

test.each(ALIKE)('with %s, also holding %s or %s shows different tiles', (both, first, second, shows) => {
  const [a, b] = [first, second].map((rest) => tiles(both + rest)) as [TileId[], TileId[]];
  expect(waits(a, [])).not.toEqual(waits(b, []));
  const [x, y] = [a, b].map((hand) => shownTiles(hand, [])) as [TileId[], TileId[]];
  expect([x.length, y.length]).toEqual(shows);
  expect(x.join()).not.toBe(y.join());
  expectRead(seenOf(a, [], x), a, [], first);
  expectRead(seenOf(b, [], y), b, [], second);
});

/** Every way to fill up what is hidden, by kinds: sets and at most one pair, or pairs. The tiles that the reader sees are gone. */
function* possibleHands({ shown, kans, hidden }: Seen): Generator<TileId[]> {
  const gone = new Set<string>([...shown, ...kans.flat()]);
  const free = TILES.filter((tile) => !gone.has(tile));
  const kinds = [...Array(34).keys()];
  const sets = kinds.flatMap((k) => (k < 27 && k % 9 < 7 ? [[k, k, k], [k, k + 1, k + 2]] : [[k, k, k]]));
  const pair = kinds.map((k) => [k, k]);
  const plans: number[][][][] = [[...Array<number[][]>(Math.floor(hidden / 3)).fill(sets), ...(hidden % 3 === 2 ? [pair] : [])]];
  if (hidden % 2 === 0 && kans.length === 0) plans.push(Array<number[][]>(hidden / 2).fill(pair));
  function* fill(plan: number[][][], at: number, from: number, left: TileId[], held: TileId[]): Generator<TileId[]> {
    if (at === plan.length) return yield held;
    const same = plan[at] === plan[at - 1];
    for (let i = same ? from : 0; i < plan[at]!.length; i++) {
      // The Aka Chun can be a five here as well.
      const fives = plan[at]![i]!.findIndex((k) => [4, 13, 22].includes(k));
      for (const wild of fives >= 0 && left.includes('7zr') ? [false, true] : [false]) {
        const rest = [...left];
        const taken = plan[at]![i]!.map((k, j) => {
          const index = rest.findIndex((tile) => (wild && j === fives ? tile === '7zr' : kindOf(tile) === k && (tile !== '7zr' || k === 33)));
          return index < 0 ? null : rest.splice(index, 1)[0]!;
        });
        if (taken.every((tile) => tile !== null)) yield* fill(plan, at + 1, i, rest, [...held, ...taken]);
      }
    }
  }
  for (const plan of plans) yield* fill(plan, 0, 0, free, []);
}

test('the public information alone leaves one answer: every hand that could show these tiles has the waits that are read', { timeout: 120_000 }, () => {
  let looked = 0;
  let others = 0;
  for (const [both, first, second] of ALIKE) {
    for (const rest of [first, second]) {
      const seen = seenOf(tiles(both + rest), [], shownTiles(tiles(both + rest), []));
      const read = readBy(seen);
      // From here on nothing but `seen` is used.
      for (const hidden of possibleHands(seen)) {
        looked += 1;
        const hand = [...(seen.shown as TileId[]), ...hidden];
        const names = new Set(waits(hand, []).map(kindName));
        const four = (name: string) => hand.filter((tile) => face(tile) === name).length === 4;
        if (names.size === 0 || ([...names].every((name) => read.has(name)) && [...read].every((name) => names.has(name) || four(name)))) continue;
        others += 1;
        expect(shownTiles(hand, []).join(), hand.join(' ')).not.toBe(seen.shown.join());
      }
    }
  }
  expect(looked).toBeGreaterThan(40_000);
  expect(others).toBeGreaterThan(20);
});

describe('what the other players are sent', () => {
  const open = (hand: string, draws: string, discard: string) =>
    Game.deal({ hands: [hand, '', '', ''], draws }).do(0, 'riichi', discard, true).pass();
  const seenBy = (g: Game, seat: Seat) => viewFor(g.state, seat).players[0]!;

  test('a closed kan of shown tiles takes them out of the shown ones, and the rest still tells the waits', () => {
    // Without the three fives a reader would also fear a 5m.
    const g = open('5mr5ma5mb123p456p789p7zr', '1z 9s8s9s 5mg', '1z');
    for (const kan of [false, true]) {
      if (kan) g.discards(1, '9s8s9s').do(0, 'ankan').pass();
      const { shown, melds, concealedCount } = seenBy(g, 1);
      expect(shown).toEqual(kan ? ['7zr'] : ['5mr', '5ma', '5mb', '7zr']);
      const read = readBy({ shown: shown!, kans: melds.map((meld) => meld.tiles), hidden: concealedCount - shown!.length });
      expect([...read].sort()).toEqual(['5p', '5s', '7z']);
      expect(concealedCount).toBe(kan ? 10 : 13);
    }
  });

  test('a furiten player shows the same as any other, and nothing says it', () => {
    for (const river of ['7s', '1z']) {
      const g = open('123m456p789m99p68s', `${river} 1z`, river);
      expect(viewFor(g.state, 0).furiten).toBe(river === '7s');
      for (const seat of [1, 2, 3] as const) {
        expect(seenBy(g, seat).shown!.map(face)).toEqual(['6s', '8s']);
        expect(JSON.stringify(viewFor(g.state, seat).players)).not.toMatch(/furiten|waits|missed/i);
        expect(viewFor(g.state, seat).furiten).toBe(false);
      }
    }
  });
});

/** Ready closed hands of all kinds, and what they show. */
function* readyHands(seed: number, hands: number) {
  const random = seededRandom(seed);
  for (let n = 0; n < hands; ) {
    const win = randomWin(random, { special: true });
    const [concealed, melds] = [win.concealed, [...win.melds]];
    if (melds.some((meld) => meld.type !== 'ankan') || waits(concealed, melds).length === 0) continue;
    n += 1;
    yield { concealed, melds, shown: shownTiles(concealed, melds) };
  }
}

test('everybody reads the real waits, from public information alone', { timeout: 60_000 }, () => {
  const seen = { sevenPairs: 0, akaChun: 0, kans: 0, allFour: 0, allThirteen: 0 };
  for (const { concealed, melds, shown } of readyHands(3, 3_000)) {
    const what = `${concealed.join(' ')} shows ${shown.join(' ')}`;
    const view = seenOf(concealed, melds, shown);
    expectRead(view, concealed, melds, what);
    const read = [...readBy(view)].sort();
    expect(shownWaits(shown, melds).map(kindName).sort(), what).toEqual(read);
    const counts = [...new Set(concealed.map(kindOf))].map((kind) => concealed.filter((tile) => kindOf(tile) === kind).length);
    if (melds.length === 0 && counts.filter((n) => n % 2 === 1).length === 1) seen.sevenPairs += 1;
    if (concealed.includes('7zr')) seen.akaChun += 1;
    if (melds.length > 0) seen.kans += 1;
    if (read.length > waits(concealed, melds).length) seen.allFour += 1;
    if (shown.length === 13) seen.allThirteen += 1;
  }
  for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(5);
});

test('what is shown tells every wait, and nothing smaller does: compared with a brute-force search', { timeout: 60_000 }, () => {
  const sizes = new Set<number>();
  const seen = { choices: 0, shownWild: 0, hiddenWild: 0, kans: 0 };
  for (const { concealed, melds, shown } of readyHands(1, 150)) {
    const what = `${concealed.join(' ')} shows ${shown.join(' ')}`;
    const all = [...waitsOf(concealed, melds)].sort().join();
    const special = shown.filter(isSpecial).length;
    expect(shown, what).toEqual(sortTiles(shown));
    expect(new Set(shown).size, what).toBe(shown.length);
    let found = false;
    // Parts with the same tiles in another order of equal copies need only one look.
    const looked = new Set<string>();
    for (let part = 1; part < 1 << concealed.length; part++) {
      const open = concealed.filter((_, i) => part & (1 << i));
      if (open.length > shown.length) continue;
      const own = open.length === shown.length && open.every((tile) => shown.includes(tile));
      const better = open.length < shown.length || open.filter(isSpecial).length < special;
      const key = sortTiles(open).map((tile) => (tile === '7zr' ? tile : tile.slice(0, 2))).join();
      if (!own && looked.has(key + better)) continue;
      looked.add(key + better);
      const hidden = concealed.filter((tile) => !open.includes(tile));
      if ([...waitsOf(open, melds, hidden)].sort().join() !== all) continue;
      const held = concealed.map(face);
      const read = [...readBy(seenOf(concealed, melds, open))].filter((name) => held.filter((n) => n === name).length < 4);
      if (read.sort().join() !== all) continue;
      if (own) found = true;
      else if (better) throw new Error(`${what}, but ${open.join(' ')} is enough.`);
      else seen.choices += 1;
    }
    expect(found, what).toBe(true);
    sizes.add(shown.length);
    if (concealed.includes('7zr')) seen[shown.includes('7zr') ? 'shownWild' : 'hiddenWild'] += 1;
    if (melds.length > 0) seen.kans += 1;
  }
  for (const size of [1, 2, 4, 5, 7, 13]) expect(sizes, `${size} tiles`).toContain(size);
  // Not one of these may be so rare that the comparison proves nothing.
  for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(5);
});

test('after a closed kan that is allowed, the shown tiles without it still tell the waits', { timeout: 60_000 }, () => {
  const seen = { kans: 0, ofShownTiles: 0 };
  for (const { concealed, melds, shown } of readyHands(2, 3_000)) {
    for (const kind of new Set(concealed.map(kindOf))) {
      const held = concealed.filter((tile) => kindOf(tile) === kind);
      if (held.length !== 3) continue;
      const kan: Meld = { type: 'ankan', tiles: TILES.filter((tile) => kindOf(tile) === kind), called: null, from: null };
      if (!kanKeepsRiichiHand(concealed, melds, kan)) continue;
      seen.kans += 1;
      const rest = concealed.filter((tile) => !held.includes(tile));
      const still = shown.filter((tile) => !held.includes(tile));
      if (still.length < shown.length) seen.ofShownTiles += 1;
      expectRead(seenOf(rest, [...melds, kan], still), rest, [...melds, kan], `${concealed.join(' ')} shows ${shown.join(' ')}, kan of ${kindName(kind)}`);
    }
  }
  expect(seen.kans).toBeGreaterThan(100);
  expect(seen.ofShownTiles).toBeGreaterThan(0);
});
